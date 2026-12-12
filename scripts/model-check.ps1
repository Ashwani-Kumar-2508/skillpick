$ErrorActionPreference = "Stop"
$models = @(
    @("bge-small-en-v1.5", "ea104dacec62c0de699686887e3f920caeb4f3e3", "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4"),
    @("ms-marco-MiniLM-L-6-v2", "a09144355adeed5f58c8ed011d209bf8ee5a1fec", "e9d8ebf845c413e981c175bfe49a3bfa9b3dcce2a3ba54875ee5df5a58639fbe")
)
foreach ($model in $models) {
    $name, $rev, $digest = $model
    $root = Join-Path $PSScriptRoot "../catalog/.work/model-check/Xenova/$name"
    New-Item -ItemType Directory -Path (Join-Path $root "onnx") -Force | Out-Null
    foreach ($part in "config.json","tokenizer_config.json","tokenizer.json","onnx/model_quantized.onnx") {
        $path = Join-Path $root $part
        if (!(Test-Path -LiteralPath $path)) {
            Invoke-WebRequest -Uri "https://huggingface.co/Xenova/$name/resolve/$rev/$part" -OutFile "$path.tmp" -TimeoutSec 90
            Move-Item -LiteralPath "$path.tmp" -Destination $path
        }
        if ($part.EndsWith(".onnx") -and (Get-FileHash -LiteralPath $path).Hash -ne $digest) { throw "Wrong model digest for $name" }
    }
}
pnpm.cmd exec tsx scripts/model-check.ts
if ($LASTEXITCODE) { throw "Offline encoder test failed" }
