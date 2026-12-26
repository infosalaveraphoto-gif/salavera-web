# Servidor local de la previsualización de Captación (solo para este equipo).
# Sirve la carpeta "sitio" en http://localhost:8020/ . No necesita instalar nada.
param([int]$Puerto = 8020)
$ErrorActionPreference = 'Stop'
$raiz = Join-Path $PSScriptRoot 'sitio'
$tipos = @{
  '.html'='text/html; charset=utf-8'; '.htm'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8';
  '.xml'='application/xml; charset=utf-8'; '.txt'='text/plain; charset=utf-8'; '.svg'='image/svg+xml';
  '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.webp'='image/webp'; '.gif'='image/gif'; '.ico'='image/x-icon';
  '.mp4'='video/mp4'; '.webm'='video/webm'; '.mp3'='audio/mpeg'; '.wav'='audio/wav';
  '.woff'='font/woff'; '.woff2'='font/woff2'; '.ttf'='font/ttf'; '.wasm'='application/wasm'; '.pdf'='application/pdf'
}
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Puerto/")
try { $l.Start() } catch {
  Write-Host "No se pudo abrir el puerto $Puerto. Puede que la previsualizacion ya este abierta en otra ventana." -ForegroundColor Yellow
  Start-Process "http://localhost:$Puerto/descubre/"
  Read-Host "Pulsa Intro para cerrar"; exit 1
}
Write-Host ""
Write-Host "  SALAVERA - Previsualizacion local de Captacion" -ForegroundColor White
Write-Host "  ------------------------------------------------"
Write-Host "  Landing principal:   http://localhost:$Puerto/descubre/"
Write-Host "  Restaurantes:        http://localhost:$Puerto/descubre/restaurantes/"
Write-Host "  Videoclips:          http://localhost:$Puerto/descubre/videoclips/"
Write-Host "  Panel privado:       http://localhost:$Puerto/admin/   (contrasena: prueba-123)"
Write-Host "  Web completa:        http://localhost:$Puerto/"
Write-Host ""
Write-Host "  Deja esta ventana abierta mientras pruebas. Cierrala para apagar la previsualizacion." -ForegroundColor DarkGray
Start-Process "http://localhost:$Puerto/descubre/"
$raizFull = [System.IO.Path]::GetFullPath($raiz)
while ($l.IsListening) {
  try { $c = $l.GetContext() } catch { break }
  $res = $c.Response
  try {
    $ruta = [System.Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/')
    $f = [System.IO.Path]::GetFullPath((Join-Path $raizFull $ruta))
    if (-not $f.StartsWith($raizFull)) { $res.StatusCode = 403; $res.Close(); continue }
    if (Test-Path -LiteralPath $f -PathType Container) {
      if (-not $c.Request.Url.AbsolutePath.EndsWith('/')) { $res.StatusCode = 301; $res.RedirectLocation = $c.Request.Url.AbsolutePath + '/'; $res.Close(); continue }
      $f = Join-Path $f 'index.html'
    }
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) {
      $res.StatusCode = 404; $f = Join-Path $raizFull '404.html'
      if (-not (Test-Path -LiteralPath $f)) { $res.Close(); continue }
    }
    $ext = [System.IO.Path]::GetExtension($f).ToLower()
    $res.ContentType = $(if ($tipos.ContainsKey($ext)) { $tipos[$ext] } else { 'application/octet-stream' })
    $res.Headers.Add('Cache-Control', 'no-cache')
    $res.Headers.Add('Accept-Ranges', 'bytes')
    $fs = [System.IO.File]::OpenRead($f)
    try {
      $len = $fs.Length; $ini = 0; $fin = $len - 1
      $rango = $c.Request.Headers['Range']
      if ($rango -and $rango -match '^bytes=(\d*)-(\d*)$') {
        if ($matches[1] -ne '') { $ini = [int64]$matches[1] }
        if ($matches[2] -ne '') { $fin = [Math]::Min([int64]$matches[2], $len - 1) }
        if ($matches[1] -eq '' -and $matches[2] -ne '') { $ini = $len - [int64]$matches[2]; $fin = $len - 1 }
        $res.StatusCode = 206
        $res.Headers.Add('Content-Range', "bytes $ini-$fin/$len")
      }
      $res.ContentLength64 = $fin - $ini + 1
      if ($c.Request.HttpMethod -ne 'HEAD') {
        $fs.Position = $ini; $resto = $fin - $ini + 1; $buf = New-Object byte[] 262144
        while ($resto -gt 0) { $n = $fs.Read($buf, 0, [int][Math]::Min($buf.Length, $resto)); if ($n -le 0) { break }; $res.OutputStream.Write($buf, 0, $n); $resto -= $n }
      }
    } finally { $fs.Close() }
  } catch { } finally { try { $res.Close() } catch { } }
}
