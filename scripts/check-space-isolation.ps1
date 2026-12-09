$base='http://127.0.0.1:3000/api'
function Login($e,$p){ (Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$e;password=$p}|ConvertTo-Json)).accessToken }
$admin=Login 'admin@alm.local' 'admin1234'
$AH=@{Authorization="Bearer $admin"}

# 1) 관리자만 새 스페이스를 만들고, 개발자에게는 안 보이는지 확인
try {
  $created = Invoke-RestMethod "$base/spaces" -Method Post -Headers $AH -ContentType 'application/json' -Body (@{key='SECRET';name='비밀 프로젝트';orgId='default-org'}|ConvertTo-Json)
  "created SECRET ($($created.id.Substring(0,8)))"
} catch {
  "create skipped (이미 존재하거나 실패): $($_.Exception.Message)"
}

$dev=Login 'dev@alm.local' 'dev1234'
$devKeys  = ((Invoke-RestMethod "$base/spaces" -Headers @{Authorization="Bearer $dev"})  | ForEach-Object { $_.key }) -join ','
$adminKeys= ((Invoke-RestMethod "$base/spaces" -Headers $AH) | ForEach-Object { $_.key }) -join ','
"dev sees:   $devKeys"
"admin sees: $adminKeys"

# 2) 개발자가 SECRET 스페이스에 직접 접근 시도 -> 403 이어야 한다
try {
  Invoke-RestMethod "$base/spaces/SECRET" -Headers @{Authorization="Bearer $dev"} | Out-Null
  "FAIL: dev read SECRET space"
} catch {
  "OK  dev blocked on SECRET with $([int]$_.Exception.Response.StatusCode)"
}

# 3) 정리: 테스트로 만든 SECRET 스페이스 제거
if ($created) {
  try {
    Invoke-RestMethod "$base/spaces/SECRET" -Method Delete -Headers $AH | Out-Null
    "cleaned up SECRET"
  } catch {
    "cleanup failed: $($_.Exception.Message)"
  }
}
