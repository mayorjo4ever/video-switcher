# A stand-in for another app's window, for check-windows-app.mjs to find.
param([string]$Title, [string]$State = 'Normal')
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object System.Windows.Forms.Form
$form.Text = $Title
$form.WindowState = $State
$form.BackColor = 'Red'
[System.Windows.Forms.Application]::Run($form)
