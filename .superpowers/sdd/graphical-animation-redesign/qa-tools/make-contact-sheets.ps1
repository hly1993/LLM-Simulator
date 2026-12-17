# 为逐集/应用篇/1024 布局截图生成 2 列拼图（仅 QA 目检辅助，写入 qa/contact-*.png）。
param(
  [string]$QaDir = (Join-Path (Get-Location) '.superpowers/sdd/graphical-animation-redesign/qa')
)
Add-Type -AssemblyName System.Drawing

function New-Sheet {
  param([string]$OutName, [string[]]$Files, [int]$Cols = 2, [int]$CellW = 800, [int]$CellH = 500)
  $existing = @($Files | Where-Object { Test-Path (Join-Path $QaDir $_) })
  if ($existing.Count -eq 0) { Write-Output "SKIP $OutName (no files)"; return }
  $rows = [Math]::Ceiling($existing.Count / $Cols)
  $bmp = New-Object System.Drawing.Bitmap ($Cols * $CellW), ($rows * $CellH)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::FromArgb(8, 10, 18))
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $font = New-Object System.Drawing.Font('Segoe UI', 13, [System.Drawing.FontStyle]::Bold)
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 232, 200, 130))
  $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(215, 8, 10, 18))
  for ($i = 0; $i -lt $existing.Count; $i++) {
    $p = Join-Path $QaDir $existing[$i]
    $img = [System.Drawing.Image]::FromFile($p)
    $x = ($i % $Cols) * $CellW
    $y = [Math]::Floor($i / $Cols) * $CellH
    $g.DrawImage($img, $x, $y, $CellW, $CellH)
    $g.FillRectangle($bgBrush, $x, $y, $CellW, 24)
    $g.DrawString($existing[$i], $font, $brush, [single]($x + 4), [single]($y + 3))
    $img.Dispose()
  }
  $bmp.Save((Join-Path $QaDir $OutName), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Output "SHEET $OutName ($($existing.Count) frames, cols=$Cols)"
}

$ids = @(
  @('01', 'attention'),
  @('02', 'self-attention'),
  @('03', 'transformer'),
  @('04', 'tokens-embeddings'),
  @('05', 'positional-encoding'),
  @('06', 'ffn-residual-layernorm'),
  @('07', 'kv-cache-generation')
)
foreach ($pair in $ids) {
  $n = $pair[0]
  $id = $pair[1]
  $all = Get-ChildItem -Path $QaDir -Filter "ep$n-$id-*.png" | Sort-Object { $_.Name -replace '-end\.png$', '-zz-end.png' } | ForEach-Object { $_.Name }
  New-Sheet -OutName "contact-ep$n-$id.png" -Files $all
}

$lh = Get-ChildItem -Path $QaDir -Filter 'app-lighthouse-s*.png' | Sort-Object { $_.Name -replace '-end\.png$', '-zz-end.png' } | ForEach-Object { $_.Name }
New-Sheet -OutName 'contact-app-lighthouse.png' -Files $lh
$custom = @('app-cat-s1-input-mid.png', 'app-cat-s3-vision-mid.png', 'app-custom7-decode-mid.png', 'app-1token-decode-mid.png', 'app-editor-upload-1600x1000.png')
New-Sheet -OutName 'contact-app-custom.png' -Files $custom
$layout = @(
  'series-transformer-1024x768.png',
  'series-1024x768-top.png',
  'app-lighthouse-1024x768.png',
  'app-1024x768-top.png',
  'app-editor-1024x768.png',
  'modal-auto-1024x768.png',
  'modal-app-1024x768.png'
)
New-Sheet -OutName 'contact-layout-1024.png' -Files $layout
$shell = @(
  'overview-1600x1000-top.png',
  'overview-1600x1000-app.png',
  'overview-1024x768-top.png',
  'overview-1024x768-app.png',
  'series-reduced-1600x1000.png',
  'modal-auto-ep1-1600x1000.png'
)
New-Sheet -OutName 'contact-shell.png' -Files $shell
