import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  Res,
  HttpCode,
  UnauthorizedException,
} from '@nestjs/common';
import { Response } from 'express';
import { Subject } from 'rxjs';
import { JwtService } from '@nestjs/jwt';
import { McpService } from './mcp.service';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';

interface SseSession {
  subject: Subject<{ event: string; data: any }>;
}

/**
 * MCP 서버 엔드포인트.
 *
 * 보안 모델 (이전 구현은 x-user-id 헤더를 그대로 믿어 누구나 쓰기가 가능했다):
 *  1) Bearer JWT 가 있으면 JWT 로 사용자를 확정한다 (일반 API 와 동일한 신뢰 수준).
 *  2) 없으면 x-mcp-api-key 가 MCP_API_KEY 와 일치해야 하고, x-user-id 는
 *     실제로 존재하는 활성·승인된 사용자여야 한다.
 *  3) 둘 다 없으면 401. (MCP_API_KEY 가 미설정이면 API 키 경로 자체를 막는다 — fail closed)
 *
 * 이후 모든 도구 호출은 PolicyService 로 권한을 검사한다(서비스 계층).
 */
@Public()
@Controller('mcp')
export class McpController {
  private sessions = new Map<string, SseSession>();

  constructor(
    private mcpService: McpService,
    private jwt: JwtService,
    private prisma: PrismaService,
  ) {}

  /**
   * 요청에서 실제 사용자를 확정한다. 확정할 수 없으면 401.
   * 반환값은 { id, email } 형태이며 PolicyService 가 그대로 쓴다.
   */
  private async resolveUser(req: any) {
    // 1) Bearer JWT 우선
    const auth: string | undefined = req.headers['authorization'];
    if (auth?.startsWith('Bearer ')) {
      const token = auth.slice(7);
      let payload: any;
      try {
        payload = await this.jwt.verifyAsync(token, {
          secret: process.env.JWT_SECRET || 'dev-secret',
        });
      } catch {
        throw new UnauthorizedException('유효하지 않은 토큰입니다.');
      }
      if (payload?.typ === 'refresh') throw new UnauthorizedException('refresh 토큰은 사용할 수 없습니다.');
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      return this.assertUsableUser(user);
    }

    // 2) API 키 + x-user-id (서버 간 연동)
    const expected = process.env.MCP_API_KEY;
    if (expected) {
      const provided = req.headers['x-mcp-api-key'] || req.query.apiKey;
      if (provided && provided === expected) {
        const userId = req.headers['x-user-id'];
        if (!userId) throw new UnauthorizedException('x-user-id 가 필요합니다.');
        const user = await this.prisma.user.findUnique({ where: { id: String(userId) } });
        return this.assertUsableUser(user);
      }
    }

    throw new UnauthorizedException('MCP 인증이 필요합니다.');
  }

  private assertUsableUser(user: any) {
    if (!user || !user.isActive || !user.isApproved) {
      throw new UnauthorizedException('사용할 수 없는 계정입니다.');
    }
    return { id: user.id, email: user.email };
  }

  // ── Streamable HTTP (권장) ───────────────────────────────
  @Post()
  @HttpCode(200)
  async handleHttp(@Body() request: any, @Req() req: any) {
    const user = await this.resolveUser(req);
    try {
      const result = await this.mcpService.handleMethod(request.method, request.params, user);
      return { jsonrpc: '2.0', id: request.id ?? null, result };
    } catch (e: any) {
      return {
        jsonrpc: '2.0',
        id: request.id ?? null,
        error: { code: -32603, message: e.message || 'Internal error' },
      };
    }
  }

  // ── SSE 세션 시작 ────────────────────────────────────────
  @Get('sse')
  async sse(@Req() req: any, @Res() res: Response) {
    await this.resolveUser(req);

    const sessionId = crypto.randomUUID();
    const subject = new Subject<{ event: string; data: any }>();
    this.sessions.set(sessionId, { subject });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const write = (event: string, data: any) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);
    };

    // MCP SSE 규격: 클라이언트가 POST 할 endpoint 안내
    write('endpoint', `/api/mcp/message?sessionId=${sessionId}`);

    const sub = subject.subscribe((msg) => write(msg.event, msg.data));

    // 30초 keepalive
    const ka = setInterval(() => res.write(': keepalive\n\n'), 30000);

    req.on('close', () => {
      clearInterval(ka);
      sub.unsubscribe();
      this.sessions.delete(sessionId);
      res.end();
    });
  }

  // ── SSE 메시지 수신 ──────────────────────────────────────
  @Post('message')
  @HttpCode(202)
  async handleMessage(
    @Body() request: any,
    @Query('sessionId') sessionId: string,
    @Req() req: any,
  ) {
    const user = await this.resolveUser(req);

    // 알림(notification)은 응답 없음
    const isNotification = request.id === undefined || request.id === null;

    const result = await this.mcpService
      .handleMethod(request.method, request.params, user)
      .then((r) => ({ jsonrpc: '2.0', id: request.id ?? null, result: r }))
      .catch((e) => ({ jsonrpc: '2.0', id: request.id ?? null, error: { code: -32603, message: e.message } }));

    if (isNotification) return {};

    const session = sessionId ? this.sessions.get(sessionId) : undefined;
    if (session) {
      session.subject.next({ event: 'message', data: result });
      return {};
    }
    // 세션이 없으면 직접 결과 반환 (디버깅/단발 호출)
    return result;
  }

  // ── 헬스/정보 ────────────────────────────────────────────
  @Get()
  async info(@Req() req: any) {
    await this.resolveUser(req);
    return {
      name: 'alm-mcp-server',
      version: '1.0.0',
      protocol: 'mcp',
      transports: ['streamable-http (POST /api/mcp)', 'sse (GET /api/mcp/sse)'],
      tools: this.mcpService.getToolDefinitions().map((t) => t.name),
    };
  }
}
