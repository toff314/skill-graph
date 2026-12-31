$ErrorActionPreference = "Stop"
$out = "D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs"
$docx = Join-Path $out "04-论文-数字人力资源管理优化方案.docx"
$pdf = Join-Path $out "04-论文-预览.pdf"
$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
  $doc = $word.Documents.Open($docx)
  $doc.Fields.Update() | Out-Null
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Fields.Update() | Out-Null
  $pages = $doc.ComputeStatistics(2)
  $words = $doc.ComputeStatistics(0)
  Write-Output "PAGES=$pages WORDS=$words"
  $doc.Save()
  $doc.ExportAsFixedFormat($pdf, 17)
  $doc.Close($true)
} finally {
  $word.Quit()
}
Write-Output ("DOCX " + (Get-Item $docx).Length + " " + (Get-Item $docx).LastWriteTime)
Write-Output ("PDF  " + (Get-Item $pdf).Length + " " + (Get-Item $pdf).LastWriteTime)
