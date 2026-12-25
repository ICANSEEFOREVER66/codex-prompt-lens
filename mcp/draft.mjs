// Windows-only bridge for the local panel in the Codex desktop split view.
// Use a specific UI Automation element. No clipboard, simulated keys or Send action.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const script = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Finish-Draft([string]$state) { [Console]::Out.Write($state); exit 0 }
function Clean-Lines([string]$s) { return $s.Replace([string][char]13+[char]10,[string][char]10).Replace([char]13,[char]10) }
try {
  $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
  $request = ConvertFrom-Json -InputObject $json
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
  $a = [System.Windows.Automation.AutomationElement]
  $type = [System.Windows.Automation.ControlType]
  $scope = [System.Windows.Automation.TreeScope]::Descendants
  $valuePattern = [System.Windows.Automation.ValuePattern]::Pattern
  function Find-Controls($root,$kind) {
    $filter = [System.Windows.Automation.PropertyCondition]::new($a::ControlTypeProperty,$kind)
    return $root.FindAll($scope,$filter)
  }
  $focused = $a::FocusedElement
  $app = Get-Process -Id $focused.Current.ProcessId
  if (!$app.MainWindowHandle -or $app.Path -notmatch '\\WindowsApps\\OpenAI\.Codex_[\d.]+_(x64|arm64)__2p2nqsd0c76g0\\app\\(ChatGPT|Codex)\.exe$') { Finish-Draft context }
  $win = $a::FromHandle($app.MainWindowHandle)
  $documents = @(Find-Controls $win $type::Document | Where-Object { !$_.Current.IsOffscreen })
  $origin = [string]$request.url
  $panels = @($documents | Where-Object {
    $_.Current.Name -like 'Prompt Lens*' -and
      ($_.GetCurrentPattern($valuePattern).Current.Value -split '#')[0] -ceq $origin
  })
  if ($panels.Count -ne 1) { Finish-Draft context }
  $panel = $panels[0]
  $actions = @(Find-Controls $panel $type::Button |
    Where-Object { !$_.Current.IsOffscreen -and $_.Current.AutomationId -in @('adopt','openBtn') -and $_.Current.HasKeyboardFocus })
  if ($actions.Count -ne 1) { Finish-Draft context }
  $button = $actions[0]
  function Test-PanelFocus {
    $f = $a::FocusedElement
    return ($f.Current.ProcessId -eq $app.Id -and !$panel.Current.IsOffscreen -and !$button.Current.IsOffscreen -and
      $f.Equals($button) -and
      ($panel.GetCurrentPattern($valuePattern).Current.Value -split '#')[0] -ceq $origin)
  }
  if (!(Test-PanelFocus)) { Finish-Draft context }
  $chats = @($documents | Where-Object { $_.GetCurrentPattern($valuePattern).Current.Value -match '^app://' })
  if ($chats.Count -ne 1) { Finish-Draft context }
  $fields = @(Find-Controls $chats[0] $type::Edit | Where-Object {
    $c = $_.Current
    $c.ProcessId -eq $app.Id -and !$c.IsOffscreen -and !$c.IsPassword -and $c.IsEnabled -and
    $c.IsKeyboardFocusable -and $c.ClassName -match '^ProseMirror( |$)' -and $c.Name -match 'Codex|ChatGPT' -and
    $c.BoundingRectangle.Right -le $panel.Current.BoundingRectangle.Left + 1
  })
  if ($fields.Count -ne 1) { Finish-Draft context }
  $field = $fields[0]
  $value = $field.GetCurrentPattern($valuePattern)
  if ($value.Current.IsReadOnly) { Finish-Draft context }
  $existing = $value.Current.Value
  $text = Clean-Lines $request.text
  $original = Clean-Lines $existing
  # Chromium represents an empty ProseMirror paragraph as one line feed.
  if ($original -ceq [string][char]10) { $original = '' }
  if ($original.TrimEnd([char]10).EndsWith($text.TrimEnd([char]10),[StringComparison]::Ordinal)) { Finish-Draft duplicate }
  $range = $field.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange
  if ($range.GetChildren().Length -gt 0 -or $original.Length -gt 30000 -or
      (Clean-Lines $range.GetText(-1)).TrimEnd([char]10) -cne $original.TrimEnd([char]10)) { Finish-Draft occupied }
  if ($original.Length) {
    if (!$original.EndsWith([string][char]10)) { $original += [char]10 }
    $text = $original + $text
  }
  if (!(Test-PanelFocus) -or $field.Current.IsOffscreen -or $value.Current.Value -cne $existing) { Finish-Draft context }
  $value.SetValue($text)
  Start-Sleep -Milliseconds 160
  $written = Clean-Lines $value.Current.Value
  if ($written -cne $text -and $written -cne ($text + [char]10)) { Finish-Draft unknown }
  if (Test-PanelFocus) { $field.SetFocus() }
  Finish-Draft ok
} catch { Finish-Draft unknown }
`;

export function windowsDraftWriter({text, url, signal}) {
  if (process.platform !== 'win32' || signal?.aborted ||
      !/^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(url) ||
      typeof text !== 'string' || !text.trim() || text.length > 31000 || text.includes('\0')) return 'context';
  const executable = join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  return new Promise(resolve => {
    const child = spawn(executable,['-NoProfile','-NonInteractive','-Command',script],{
      signal, shell:false, windowsHide:true, timeout:7000, stdio:['pipe','pipe','ignore']
    });
    let state = '';
    child.stdout.setEncoding('ascii').on('data',chunk => {
      state += chunk;
      if (state.length > 32) child.kill();
    });
    child.once('error',()=>resolve('unknown'));
    child.stdin.once('error',()=>resolve('unknown'));
    child.once('close',code => resolve(code === 0 && ['ok','context','occupied','duplicate'].includes(state) ? state : 'unknown'));
    child.stdin.end(Buffer.from(JSON.stringify({text,url}),'utf8').toString('base64'));
  });
}
