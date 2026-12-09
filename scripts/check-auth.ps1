$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:3000/api'

function Login($email, $pw) {
  $r = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$email;password=$pw} | ConvertTo-Json)
  return $r.accessToken
}

Write-Output "=== 1) /auth/me now carries roles ==="
$admin = Login 'admin@alm.local' 'admin1234'
$me = Invoke-RestMethod "$base/auth/me" -Headers @{Authorization="Bearer $admin"}
"admin roles: $($me.roles -join ',')"

Write-Output ""
Write-Output "=== 2) global search (was 500) ==="
$s = Invoke-RestMethod "$base/search?q=DEMO-1" -Headers @{Authorization="Bearer $admin"}
"hits=$($s.total)"
$s.hits | Select-Object -First 3 | ForEach-Object { "  [$($_.type)] $($_.key) $($_.title) score=$($_.score)" }

Write-Output ""
Write-Output "=== 3) search ranks DEMO-1 above DEMO-10 ==="
"first key = $($s.hits[0].key)"

Write-Output ""
Write-Output "=== 4) tester cannot create a space (was open to everyone) ==="
$tester = Login 'tester@alm.local' 'test1234'
try {
  Invoke-RestMethod "$base/spaces" -Method Post -Headers @{Authorization="Bearer $tester"} -ContentType 'application/json' -Body (@{key='HACK';name='hack';orgId='default-org'} | ConvertTo-Json) | Out-Null
  "FAIL: tester created a space"
} catch {
  "OK  blocked with $([int]$_.Exception.Response.StatusCode)"
}

Write-Output ""
Write-Output "=== 5) tester CAN read issues ==="
try {
  $iss = Invoke-RestMethod "$base/spaces/DEMO/issues" -Headers @{Authorization="Bearer $tester"}
  "OK  tester sees $($iss.Count) issues"
} catch { "FAIL: $($_.Exception.Message)" }

Write-Output ""
Write-Output "=== 6) unauthenticated search is rejected ==="
try {
  Invoke-RestMethod "$base/search?q=DEMO" | Out-Null
  "FAIL: anonymous search allowed"
} catch { "OK  blocked with $([int]$_.Exception.Response.StatusCode)" }
