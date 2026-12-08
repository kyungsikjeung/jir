# API 레벨 스모크 테스트: 화면이 의존하는 엔드포인트가 실제 데이터로 응답하는지 확인한다.
$ErrorActionPreference = 'Continue'
$base = 'http://127.0.0.1:3000/api'
$space = 'DEMO'
$tok = (Invoke-RestMethod -Uri "$base/auth/login" -Method Post -ContentType 'application/json' `
    -Body '{"email":"admin@alm.local","password":"admin1234"}' -TimeoutSec 15).accessToken
$H = @{ Authorization = "Bearer $tok" }

function Probe([string]$name, [scriptblock]$body) {
  try {
    $r = & $body
    Write-Host ("OK   {0,-42} {1}" -f $name, $r) -ForegroundColor Green
    return $true
  } catch {
    Write-Host ("FAIL {0,-42} {1}" -f $name, $_.Exception.Message) -ForegroundColor Red
    return $false
  }
}

$fail = 0
if (-not (Probe 'GET /spaces' { (Invoke-RestMethod "$base/spaces" -Headers $H -TimeoutSec 20).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space" { (Invoke-RestMethod "$base/spaces/$space" -Headers $H).key })) { $fail++ }
if (-not (Probe "GET /spaces/$space/issues" { (Invoke-RestMethod "$base/spaces/$space/issues" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space/docs" { (Invoke-RestMethod "$base/spaces/$space/docs" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space/trace/coverage" { (Invoke-RestMethod "$base/spaces/$space/trace/coverage" -Headers $H) | ConvertTo-Json -Compress -Depth 2 })) { $fail++ }
if (-not (Probe "GET /spaces/$space/trace/suspect" { (Invoke-RestMethod "$base/spaces/$space/trace/suspect" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space/rr/assignments" { (Invoke-RestMethod "$base/spaces/$space/rr/assignments" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space/reviews" { (Invoke-RestMethod "$base/spaces/$space/reviews" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space/approvals" { (Invoke-RestMethod "$base/spaces/$space/approvals" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /spaces/$space/compliance" { (Invoke-RestMethod "$base/spaces/$space/compliance" -Headers $H) | ConvertTo-Json -Compress -Depth 2 })) { $fail++ }
if (-not (Probe "GET /spaces/$space/compliance/baselines" { (Invoke-RestMethod "$base/spaces/$space/compliance/baselines" -Headers $H).Count.ToString() })) { $fail++ }
if (-not (Probe "GET /signatures" { (Invoke-RestMethod "$base/signatures" -Headers $H -TimeoutSec 20).Count.ToString() })) { $fail++ }
if (-not (Probe "POST /audit/verify (global)" { (Invoke-RestMethod "$base/audit/verify" -Method Post -Headers $H -ContentType 'application/json' -Body '{}' -TimeoutSec 60) | ConvertTo-Json -Compress })) { $fail++ }

Write-Host ""
Write-Host "failures: $fail"
