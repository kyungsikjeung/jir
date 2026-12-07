# Windows 로컬 PostgreSQL (portable) 기동/중지 스크립트
#
# WSL2 Docker 의 postgres 대신 Windows 사용자 폴더의 portable PostgreSQL 을 쓴다.
# 이유: WSL2 VM 이 세션 재시작 때 함께 내려가면 DB 도 죽고, Windows 쪽 Prisma
# Client 는 Windows 엔진으로 생성되어 WSL 안에서는 실행되지 않는다.
#
# 사용법:
#   powershell -ExecutionPolicy Bypass -File scripts\pg.ps1 start
#   powershell -ExecutionPolicy Bypass -File scripts\pg.ps1 stop
#   powershell -ExecutionPolicy Bypass -File scripts\pg.ps1 status

param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'status', 'restart')]
  [string]$Action = 'status'
)

$ErrorActionPreference = 'Stop'
$pgHome = Join-Path $env:LOCALAPPDATA 'pg16\pgsql'
$dataDir = Join-Path $env:LOCALAPPDATA 'pg16\data'
$logFile = Join-Path $env:LOCALAPPDATA 'pg16\server.log'
$port = 5432

function Test-Ready {
  & (Join-Path $pgHome 'bin\pg_isready.exe') -h 127.0.0.1 -p $port -U alm 2>&1 | Out-Null
  return ($LASTEXITCODE -eq 0)
}

switch ($Action) {
  'start' {
    if (Test-Ready) { Write-Host 'postgres already accepting connections'; break }
    & (Join-Path $pgHome 'bin\pg_ctl.exe') -D $dataDir -l $logFile -o "-c listen_addresses=127.0.0.1 -p $port" -w start
    if (Test-Ready) { Write-Host 'postgres started' } else { Write-Error 'postgres did not become ready'; exit 1 }
  }
  'stop' {
    & (Join-Path $pgHome 'bin\pg_ctl.exe') -D $dataDir -m fast stop
  }
  'restart' {
    & (Join-Path $pgHome 'bin\pg_ctl.exe') -D $dataDir -m fast stop 2>$null
    Start-Sleep -Seconds 2
    & (Join-Path $pgHome 'bin\pg_ctl.exe') -D $dataDir -l $logFile -o "-c listen_addresses=127.0.0.1 -p $port" -w start
  }
  'status' {
    if (Test-Ready) { Write-Host 'postgres: accepting connections on 127.0.0.1:5432' }
    else { Write-Host 'postgres: not accepting connections' }
  }
}
