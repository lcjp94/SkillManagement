# Instantané, en lecture seule, de ce que SkillManagement peut changer sur un poste : à prendre avant et après un essai,
# puis à comparer. Il ne lit aucune valeur de configuration (ni clé, ni adresse) : seulement des noms et des chemins.
# Usage : powershell -NoProfile -File scripts\essai-instantane.ps1 -Sortie avant.txt [-Projet <dossier>] [-Zip <dossier>]
param(
  [Parameter(Mandatory)][string]$Sortie,
  # Le dossier de projet de la personne (pour ses skills et son .mcp.json)
  [string]$Projet,
  # Le dossier où elle a fait préparer des fichiers ZIP
  [string]$Zip
)
$ErrorActionPreference = 'Continue'
$l = [System.Collections.Generic.List[string]]::new()
function Section([string]$titre) { $l.Add(''); $l.Add("## $titre") }
function Noms($objet) { if ($objet) { $objet.PSObject.Properties.Name | Sort-Object } }
function LireJson([string]$chemin) { if (Test-Path -LiteralPath $chemin) { try { Get-Content -LiteralPath $chemin -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $null } } }

Section 'PATH personnel'
[Environment]::GetEnvironmentVariable('Path', 'User') -split ';' | Where-Object { $_ } | Sort-Object | ForEach-Object { $l.Add($_) }

# Les commandes sont celles de la liste d'outils de l'application : une seule source
Section 'Outils (commande : chemin)'
$outils = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\src\shared\data\outils.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($e in $outils.entrees) {
  $c = Get-Command $e.commande -ErrorAction SilentlyContinue | Select-Object -First 1
  $l.Add("$($e.commande) : $(if ($c) { $c.Source } else { 'absent' })")
}

Section 'Skills personnels (~/.claude/skills)'
$dossierSkills = Join-Path $HOME '.claude\skills'
if (Test-Path -LiteralPath $dossierSkills) { Get-ChildItem -LiteralPath $dossierSkills -Directory | Sort-Object Name | ForEach-Object { $l.Add($_.Name) } }

Section 'Connexions de Claude Code pour tous les projets (noms)'
Noms (LireJson (Join-Path $HOME '.claude.json')).mcpServers | ForEach-Object { $l.Add($_) }

Section 'Extensions et skills en sommeil (noms)'
$reglages = LireJson (Join-Path $HOME '.claude\settings.json')
Noms $reglages.enabledPlugins | ForEach-Object { $l.Add("extension : $_") }
Noms $reglages.skillOverrides | ForEach-Object { $l.Add("sommeil : $_") }

Section "Connexions de l'application Claude (noms)"
$configs = @(Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA 'Claude-Data\*\claude_desktop_config.json') -ErrorAction SilentlyContinue) +
  @(Get-ChildItem -Path (Join-Path $env:APPDATA 'Claude\claude_desktop_config.json') -ErrorAction SilentlyContinue)
foreach ($f in $configs) { Noms (LireJson $f.FullName).mcpServers | ForEach-Object { $l.Add($_) } }

if ($Projet) {
  Section "Dossier du projet : $Projet"
  if (Test-Path -LiteralPath $Projet) {
    $racine = (Resolve-Path -LiteralPath $Projet).Path
    Get-ChildItem -LiteralPath $racine -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(\.git|node_modules)(\\|$)' } |
      ForEach-Object { $_.FullName.Substring($racine.Length) } | Sort-Object | ForEach-Object { $l.Add($_) }
    Noms (LireJson (Join-Path $racine '.mcp.json')).mcpServers | ForEach-Object { $l.Add("connexion partagée : $_") }
  } else { $l.Add('absent') }
}

if ($Zip) {
  Section "Fichiers ZIP : $Zip"
  if (Test-Path -LiteralPath $Zip) { Get-ChildItem -LiteralPath $Zip -Filter *.zip | Sort-Object Name | ForEach-Object { $l.Add($_.Name) } } else { $l.Add('absent') }
}

$l | Set-Content -LiteralPath $Sortie -Encoding UTF8
"Instantané écrit : $Sortie ($($l.Count) lignes)"
