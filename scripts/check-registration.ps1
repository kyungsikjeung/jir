$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:3000/api'
$admin = (Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email='admin@alm.local';password='admin1234'} | ConvertTo-Json)).accessToken
$H = @{Authorization="Bearer $admin"}
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Output "=== 1) register external user (needs email verification) ==="
$ext = "ext$stamp@partner.com"
$r1 = Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body (@{email=$ext;password='Partner1234';displayName='외부 파트너'} | ConvertTo-Json)
"requiresEmailVerification = $($r1.requiresEmailVerification)"
"verificationUrl = $($r1.verificationUrl)"
$token = ($r1.verificationUrl -split 'token=')[1]

Write-Output ""
Write-Output "=== 2) external user cannot log in before approval ==="
try {
  Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$ext;password='Partner1234'} | ConvertTo-Json) | Out-Null
  "FAIL: login allowed"
} catch { "OK  blocked: $((($_.ErrorDetails.Message | ConvertFrom-Json).message))" }

Write-Output ""
Write-Output "=== 3) verify email ==="
$v = Invoke-RestMethod "$base/auth/verify-email" -Method Post -ContentType 'application/json' -Body (@{token=$token} | ConvertTo-Json)
"$($v.message)"

Write-Output ""
Write-Output "=== 4) still cannot log in before admin approval ==="
try {
  Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$ext;password='Partner1234'} | ConvertTo-Json) | Out-Null
  "FAIL: login allowed before approval"
} catch { "OK  blocked: $((($_.ErrorDetails.Message | ConvertFrom-Json).message))" }

Write-Output ""
Write-Output "=== 5) admin sees it in the approval queue ==="
$queue = Invoke-RestMethod "$base/auth/registration-requests" -Headers $H
"pending = $($queue.Count)"
$req = $queue | Where-Object { $_.email -eq $ext } | Select-Object -First 1
"  request id = $($req.id), isEmailVerified = $($req.isEmailVerified)"

Write-Output ""
Write-Output "=== 6) non-admin cannot read the queue ==="
$tester = (Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email='tester@alm.local';password='test1234'} | ConvertTo-Json)).accessToken
try {
  Invoke-RestMethod "$base/auth/registration-requests" -Headers @{Authorization="Bearer $tester"} | Out-Null
  "FAIL: tester read the approval queue"
} catch { "OK  blocked with $([int]$_.Exception.Response.StatusCode)" }

Write-Output ""
Write-Output "=== 7) approve ==="
$a = Invoke-RestMethod "$base/auth/registration-requests/decide" -Method Post -Headers $H -ContentType 'application/json' -Body (@{requestId=$req.id;decision='approved';comment='파트너사 담당자 확인'} | ConvertTo-Json)
"status = $($a.status), reviewedAt = $($a.reviewedAt)"

Write-Output ""
Write-Output "=== 8) now login succeeds as external viewer ==="
$login = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$ext;password='Partner1234'} | ConvertTo-Json)
"roles = $($login.user.roles -join ',')  isInternal = $($login.user.isInternal)"

Write-Output ""
Write-Output "=== 9) internal domain skips email verification ==="
$int = "newhire$stamp@tovis.com"
$r2 = Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body (@{email=$int;password='NewHire1234';displayName='신입사원'} | ConvertTo-Json)
"requiresEmailVerification = $($r2.requiresEmailVerification)  msg = $($r2.message)"

Write-Output ""
Write-Output "=== 10) weak password rejected ==="
try {
  Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body (@{email="weak$stamp@x.com";password='abc';displayName='약한비번'} | ConvertTo-Json) | Out-Null
  "FAIL: weak password accepted"
} catch { "OK  rejected: $((($_.ErrorDetails.Message | ConvertFrom-Json).message))" }

Write-Output ""
Write-Output "=== 11) duplicate email rejected ==="
try {
  Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body (@{email=$ext;password='Partner1234';displayName='중복'} | ConvertTo-Json) | Out-Null
  "FAIL: duplicate accepted"
} catch { "OK  rejected with $([int]$_.Exception.Response.StatusCode)" }

Write-Output ""
Write-Output "CLEANUP_EMAILS=$ext,$int"
