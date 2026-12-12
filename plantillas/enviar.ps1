param([ValidateSet('PRUEBA','ENVIO')][string]$Modo = 'PRUEBA')
# Teo Envía - envío por Outlook de escritorio - Dirección Administrativa de Ejecuciones Fiscales, Alcaldía de Bello
# Lee config.json (cuenta, asunto, cuerpo) y datos_envio.csv generados por Teo Envía.
$ErrorActionPreference = 'Stop'
$Carpeta   = $PSScriptRoot
$Config    = Get-Content (Join-Path $Carpeta 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$Cuenta    = $Config.cuenta
$PausaSeg  = [int]$Config.pausa_segundos
if ($PausaSeg -lt 1) { $PausaSeg = 4 }
$CarpetaPdf= Join-Path $Carpeta 'pdf'
$Datos     = Join-Path $Carpeta 'datos_envio.csv'
$Registro  = Join-Path $Carpeta 'registro_envios.csv'

function Rellenar([string]$plantilla, $fila) {
  $t = $plantilla
  $t = $t.Replace('{NOMBRE}',   [string]$fila.NOMBRE)
  $t = $t.Replace('{RADICADO}', [string]$fila.RADICADO)
  $t = $t.Replace('{CEDULA}',   [string]$fila.CEDULA)
  $t = $t.Replace('{CUENTA}',   [string]$Cuenta)
  $t = $t -replace "`r?`n", "`r`n"
  return $t
}

Write-Host "`n=== TEO ENVÍA - $($Config.lote) - MODO $Modo ===`n" -ForegroundColor Cyan
$filas = @(Import-Csv $Datos -Delimiter ';' -Encoding UTF8)
Write-Host "Correos en la lista: $($filas.Count)"

$faltan = @($filas | Where-Object { -not (Test-Path (Join-Path $CarpetaPdf $_.ARCHIVO_PDF)) })
if ($faltan.Count -gt 0) { Write-Host "Faltan PDF para: $($faltan.ARCHIVO_PDF -join ', ')" -ForegroundColor Red; Read-Host 'Enter para salir'; exit }
Write-Host "Todos los PDF encontrados." -ForegroundColor Green

Write-Host "Conectando con Outlook... (si se queda aquí, busca con Alt+Tab una ventana de permiso de Outlook)" -ForegroundColor DarkGray
$ol = New-Object -ComObject Outlook.Application
$acc = $null; $enNombreDe = $null
Write-Host "Cuentas en Outlook:"
foreach ($a in $ol.Session.Accounts) { Write-Host "   - $($a.SmtpAddress)"; if ($a.SmtpAddress -ieq $Cuenta) { $acc = $a } }
if (-not $acc) {
  $buzon = $null
  foreach ($s in $ol.Session.Stores) { if ($s.DisplayName -like ("*" + ($Cuenta.Split('@')[0] -replace '[\._-]','*') + "*")) { $buzon = $s } }
  if ($buzon) {
    $acc = $ol.Session.Accounts.Item(1)
    foreach ($a in $ol.Session.Accounts) { if ($a.SmtpAddress -like ('*@' + $Cuenta.Split('@')[1])) { $acc = $a; break } }
    $enNombreDe = $Cuenta
    Write-Host "$Cuenta es un buzón compartido: se enviará con $($acc.SmtpAddress) EN NOMBRE DE $Cuenta" -ForegroundColor Yellow
  } else {
    Write-Host "No encontré la cuenta ni el buzón $Cuenta en Outlook. Agrégala en Outlook de escritorio y vuelve a intentar." -ForegroundColor Red; Read-Host 'Enter para salir'; exit
  }
}
Write-Host "Enviando desde: $(if ($enNombreDe) { $enNombreDe } else { $acc.SmtpAddress })" -ForegroundColor Green

$enviados = @{}
if (Test-Path $Registro) {
  Import-Csv $Registro -Delimiter ';' -Encoding UTF8 | Where-Object { $_.ESTADO -eq 'ENVIADO' -and $_.MODO -eq 'ENVIO' } | ForEach-Object { $enviados[$_.ARCHIVO_PDF] = 1 }
} else {
  "FECHA_HORA;MODO;RADICADO;CEDULA;NOMBRE;DESTINATARIO;ARCHIVO_PDF;ESTADO;DETALLE" | Out-File $Registro -Encoding UTF8
}

function Enviar($fila, $destino) {
  $m = $null
  if (-not $enNombreDe) {
    try { $m = $acc.DeliveryStore.GetDefaultFolder(16).Items.Add('IPM.Note') } catch { $m = $null }
  }
  if (-not $m) { $m = $ol.CreateItem(0) }
  $m.SendUsingAccount = $acc
  if ($enNombreDe) { $m.SentOnBehalfOfName = $enNombreDe }
  $m.To = ($destino -replace '[,\s]+',';').Trim(';')
  $m.Subject = Rellenar $Config.asunto $fila
  $m.Body = Rellenar $Config.cuerpo $fila
  [void]$m.Attachments.Add((Join-Path $CarpetaPdf $fila.ARCHIVO_PDF))
  $m.Send()
}

function Log($fila, $destino, $estado, $detalle) {
  $l = @((Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Modo, $fila.RADICADO, $fila.CEDULA, $fila.NOMBRE, $destino, $fila.ARCHIVO_PDF, $estado, ([string]$detalle -replace ';',','))
  ($l -join ';') | Out-File $Registro -Append -Encoding UTF8
}

if ($Modo -eq 'PRUEBA') {
  $prueba = Read-Host 'Escribe tu correo personal para las 3 pruebas'
  if ($prueba -notmatch '^[^@\s]+@[^@\s]+\.[a-z]{2,}$') { Write-Host 'Correo no válido.' -ForegroundColor Red; Read-Host 'Enter'; exit }
  foreach ($f in ($filas | Select-Object -First 3)) {
    try { Enviar $f $prueba; Log $f $prueba 'ENVIADO' 'prueba'; Write-Host "Prueba enviada: $($f.ARCHIVO_PDF) (sería para $($f.CORREO))" -ForegroundColor Green }
    catch { Log $f $prueba 'ERROR' $_.Exception.Message; Write-Host "ERROR $($f.ARCHIVO_PDF): $($_.Exception.Message)" -ForegroundColor Red }
    Start-Sleep -Seconds $PausaSeg
  }
  try { $ol.Session.SendAndReceive($false) } catch {}
  Write-Host "`nRevisa tu correo $prueba (asunto, texto y adjunto). Si llegan bien, ejecuta 2_ENVIO_REAL.bat" -ForegroundColor Cyan
  Write-Host "Si no llegan en 2 minutos, revisa la Bandeja de salida de Outlook (buzón lleno o sin conexión)." -ForegroundColor DarkGray
  Read-Host 'Enter para cerrar'; exit
}

$listas = @($filas | Where-Object { -not $enviados.ContainsKey($_.ARCHIVO_PDF) })
Write-Host "Ya enviados antes: $($enviados.Count)"
Write-Host "Por enviar ahora: $($listas.Count)" -ForegroundColor Cyan
if ($listas.Count -eq 0) { Write-Host 'No hay nada pendiente.'; Read-Host 'Enter'; exit }
$ok = Read-Host "`nEscribe ENVIAR (en mayúsculas) para enviar $($listas.Count) correos reales"
if ($ok -cne 'ENVIAR') { Write-Host 'Cancelado. No se envió nada.'; Read-Host 'Enter'; exit }

$n=0; $err=0; $seguidos=0
foreach ($f in $listas) {
  $n++
  try { Enviar $f $f.CORREO; Log $f $f.CORREO 'ENVIADO' ''; $seguidos=0; Write-Host "[$n/$($listas.Count)] OK $($f.ARCHIVO_PDF) -> $($f.CORREO)" -ForegroundColor Green }
  catch { $err++; $seguidos++; Log $f $f.CORREO 'ERROR' $_.Exception.Message; Write-Host "[$n/$($listas.Count)] ERROR $($f.ARCHIVO_PDF): $($_.Exception.Message)" -ForegroundColor Red
          if ($seguidos -ge 3) { Write-Host 'Tres errores seguidos. Me detengo.' -ForegroundColor Red; break } }
  Start-Sleep -Seconds $PausaSeg
}
try { $ol.Session.SendAndReceive($false) } catch {}
Write-Host "`nTerminado. Enviados: $($n-$err)  Errores: $err" -ForegroundColor Cyan
Write-Host "Registro: $Registro"
Write-Host "Deja Outlook abierto hasta que la Bandeja de salida quede vacía."
Read-Host 'Enter para cerrar'
