$base='http://127.0.0.1:3000/api'
function Login($e,$p){ (Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$e;password=$p}|ConvertTo-Json)).accessToken }
$admin=Login 'admin@alm.local' 'admin1234'
$H=@{Authorization="Bearer $admin"}
# 관리자만 새 스페이스를 만들고, 개발자에게는 안 보이는지 확인
try {
  Invoke-RestMethod "$base/spaces" -Method Post -Headers $H -ContentType 'application/json' -Body (@{key='SECRET';name='비밀 프로젝트';orgId='default-org'}|ConvertTo-Json) | Out-Null
  "created SECRET"
} catch { "create failed: $($_.Exception.Message)" }
$dev=Login 'dev@alm.local' 'dev1234'
"dev sees: " + (((Invoke-RestMethod "$base/spaces" -Headers @{Authorization="Bearer $dev"}) | ForEach-Object { $_.key }) -join ',')
"admin sees: " + (((Invoke-RestMethod "$base/spaces" -Headers @{Authorization="Bearer $admin"}) | ForEach-Object { $_.key }) -join ',')
