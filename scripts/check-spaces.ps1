$base='http://127.0.0.1:3000/api'
function Login($e,$p){ (Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$e;password=$p}|ConvertTo-Json)).accessToken }
$admin=Login 'admin@alm.local' 'admin1234'
$dev=Login 'dev@alm.local' 'dev1234'
$aud=Login 'auditor@external.test' 'audit1234'
"admin spaces: " + ((Invoke-RestMethod "$base/spaces" -Headers @{Authorization="Bearer $admin"}) | ForEach-Object { $_.key }) -join ','
"dev   spaces: " + ((Invoke-RestMethod "$base/spaces" -Headers @{Authorization="Bearer $dev"}) | ForEach-Object { $_.key }) -join ','
"audit spaces: " + ((Invoke-RestMethod "$base/spaces" -Headers @{Authorization="Bearer $aud"}) | ForEach-Object { $_.key }) -join ','
"--- admin can read DEMO issue ---"
((Invoke-RestMethod "$base/spaces/DEMO/issues" -Headers @{Authorization="Bearer $admin"}).Count)
