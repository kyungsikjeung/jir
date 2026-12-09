$base='http://127.0.0.1:3000/api'
function Login($e,$p){ (Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body (@{email=$e;password=$p}|ConvertTo-Json)).accessToken }
$admin=Login 'admin@alm.local' 'admin1234'
$H=@{Authorization="Bearer $admin"}
$dev=Login 'dev@alm.local' 'dev1234'
$DH=@{Authorization="Bearer $dev"}

Write-Output "=== 1) admin: user list ==="
$users = Invoke-RestMethod "$base/admin/users" -Headers $H
"users = $($users.Count)"
$users | ForEach-Object { "  $($_.email)  roles=[$($_.roles -join ',')]  active=$($_.isActive)  spaces=$($_.spaceRoles.Count)" }

Write-Output ""
Write-Output "=== 2) admin: role catalog ==="
$roles = Invoke-RestMethod "$base/admin/roles" -Headers $H
$roles | ForEach-Object { "  $($_.name)  perms=$($_.permissionCount)  admin=$($_.isAdmin)" }

Write-Output ""
Write-Output "=== 3) developer CANNOT read the admin user list ==="
try { Invoke-RestMethod "$base/admin/users" -Headers $DH | Out-Null; "FAIL: dev read user list" }
catch { "OK  blocked with $([int]$_.Exception.Response.StatusCode)" }

Write-Output ""
Write-Output "=== 4) admin: organization ==="
(Invoke-RestMethod "$base/admin/organization" -Headers $H) | ConvertTo-Json -Compress

Write-Output ""
Write-Output "=== 5) admin: create department tree (전사 > 개발팀 > SW파트) ==="
$root = Invoke-RestMethod "$base/admin/departments" -Method Post -Headers $H -ContentType 'application/json' -Body (@{name='R&D 본부';key='RND'}|ConvertTo-Json)
"  root = $($root.name) ($($root.id.Substring(0,8)))"
$child = Invoke-RestMethod "$base/admin/departments" -Method Post -Headers $H -ContentType 'application/json' -Body (@{name='개발팀';key='DEV';parentId=$root.id}|ConvertTo-Json)
"  child = $($child.name), parent=$($child.parentId.Substring(0,8))"
$leaf = Invoke-RestMethod "$base/admin/departments" -Method Post -Headers $H -ContentType 'application/json' -Body (@{name='SW 파트';key='SW';parentId=$child.id}|ConvertTo-Json)
"  leaf = $($leaf.name)"

Write-Output ""
Write-Output "=== 6) list departments ==="
Invoke-RestMethod "$base/admin/departments" -Headers $H | ForEach-Object { "  $($_.key) $($_.name) parent=$($_.parentId) members=$($_.memberCount)" }

Write-Output ""
Write-Output "=== 7) assign user to department ==="
$devUser = $users | Where-Object { $_.email -eq 'dev@alm.local' }
$asg = Invoke-RestMethod "$base/admin/users/$($devUser.id)/department" -Method Patch -Headers $H -ContentType 'application/json' -Body (@{departmentId=$leaf.id}|ConvertTo-Json)
"  dev.departmentId = $($asg.departmentId)"

Write-Output ""
Write-Output "=== 8) grant reviewer role to dev (global) ==="
$reviewerRole = $roles | Where-Object { $_.name -eq 'reviewer' }
$g = Invoke-RestMethod "$base/admin/users/$($devUser.id)/roles" -Method Post -Headers $H -ContentType 'application/json' -Body (@{roleId=$reviewerRole.id}|ConvertTo-Json)
"  granted roleId=$($g.roleId)"
$after = (Invoke-RestMethod "$base/admin/users" -Headers $H) | Where-Object { $_.email -eq 'dev@alm.local' }
"  dev roles now = [$($after.roles -join ',')]"

Write-Output ""
Write-Output "=== 9) revoke reviewer role ==="
Invoke-RestMethod "$base/admin/users/$($devUser.id)/roles/$($reviewerRole.id)" -Method Delete -Headers $H | Out-Null
$after2 = (Invoke-RestMethod "$base/admin/users" -Headers $H) | Where-Object { $_.email -eq 'dev@alm.local' }
"  dev roles now = [$($after2.roles -join ',')]"

Write-Output ""
Write-Output "=== 10) cannot delete department with members ==="
try { Invoke-RestMethod "$base/admin/departments/$($leaf.id)" -Method Delete -Headers $H | Out-Null; "FAIL: deleted dept with members" }
catch { "OK  blocked: $((($_.ErrorDetails.Message|ConvertFrom-Json).message))" }

Write-Output ""
Write-Output "=== 11) cannot delete department with children ==="
try { Invoke-RestMethod "$base/admin/departments/$($root.id)" -Method Delete -Headers $H | Out-Null; "FAIL: deleted dept with children" }
catch { "OK  blocked: $((($_.ErrorDetails.Message|ConvertFrom-Json).message))" }

Write-Output ""
Write-Output "=== 12) cannot deactivate self ==="
$me = Invoke-RestMethod "$base/auth/me" -Headers $H
try { Invoke-RestMethod "$base/admin/users/$($me.id)/active" -Method Patch -Headers $H -ContentType 'application/json' -Body (@{isActive=$false}|ConvertTo-Json) | Out-Null; "FAIL: deactivated self" }
catch { "OK  blocked: $((($_.ErrorDetails.Message|ConvertFrom-Json).message))" }

Write-Output ""
Write-Output "IDS departmentRoot=$($root.id) dept=$($child.id) leaf=$($leaf.id) devUser=$($devUser.id)"
