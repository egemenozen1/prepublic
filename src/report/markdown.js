// Shareable Markdown report. Input is an already-sanitized report model.

const ICON = { critical: '🔴', high: '🟠', medium: '🟡', low: '🔵', info: '⚪' };
const STATUS = { pass: '✅', fail: '❌', warn: '⚠️', manual: '👀', skipped: '⏭️' };

const code = (s) => `\`${String(s).replace(/`/g, "'")}\``;
const text = (s) => String(s).replace(/([\\<>|])/g, '\\$1').replace(/\r?\n/g, ' ');
const loc = (l) => code(`${l.path}${l.line ? `:${l.line}` : ''}`) + (l.commit ? ` @ ${code(l.commit)}` : '') + (l.note ? ` (${text(l.note)})` : '');

export function renderMarkdown(r) {
  const out = [];
  const meta = [r.repo.branch && `branch ${code(r.repo.branch)}`, r.repo.head && `commit ${code(r.repo.head)}`, `${r.repo.trackedFiles} tracked files`].filter(Boolean).join(' · ');
  out.push(`# Prepublic report: ${text(r.repo.name)}`, '');
  out.push(`${meta}  `, `Generated ${r.generatedAt} by Prepublic ${r.tool.version}. Read-only, local scan.`, '');
  out.push(`## ${r.verdict.label} · score ${r.score}/100`, '');
  out.push(`${r.verdict.blockers} blocker${r.verdict.blockers === 1 ? '' : 's'} (critical/high) · ${r.verdict.toReview} to review (medium).  `, `> ${r.verdict.note}`, '');
  out.push('| Severity | Findings |', '|---|---:|');
  for (const [s, n] of Object.entries(r.counts)) out.push(`| ${ICON[s]} ${s} | ${n} |`);
  out.push('');

  if (r.nextSteps?.length) {
    out.push('## What to do next', '');
    r.nextSteps.forEach((s, i) => {
      out.push(`${i + 1}. **${text(s.title)}**${s.note ? `: ${text(s.note)}` : ''}`);
      for (const it of s.items) out.push(`   - ${text(it.label)}${it.where ? `: ${code(it.where)}` : ''}${it.hint ? ` → ${text(it.hint)}` : ''}${it.command ? ` (${code(it.command)})` : ''}`);
      if (s.commands.length) out.push('', '   ```sh', ...s.commands.map((x) => `   ${x}`), '   ```');
    });
    out.push('');
  }

  out.push('## Publication checklist', '');
  for (const c of r.checklist) out.push(`- ${STATUS[c.status]} **${text(c.label)}**: ${text(c.detail || c.status)}`);
  out.push('');

  out.push('## Findings', '');
  if (!r.findings.length) out.push('No findings.', '');
  for (const [cat, info] of Object.entries(r.categories)) {
    const list = r.findings.filter((f) => f.category === cat);
    if (!list.length) continue;
    out.push(`### ${info.label} (${list.length})`, '');
    for (const f of list) {
      out.push(`#### ${ICON[f.severity]} ${text(f.title)}`, '');
      out.push(`**${f.severity.toUpperCase()}** · confidence ${f.confidence} · ${f.source === 'gitleaks' ? 'Gitleaks' : 'built-in'}${f.confirmedBy ? ' · confirmed by Gitleaks' : ''} · rule ${code(f.ruleId)}`, '');
      out.push(text(f.summary), '');
      if (f.why) out.push(`*Why it matters:* ${text(f.why)}`, '');
      if (f.actions.length) {
        out.push('*What to do:*', '');
        f.actions.forEach((a, i) => out.push(`${i + 1}. ${a.replace(/\r?\n/g, ' ')}`));
        out.push('');
      }
      if (f.commands.length) out.push('```sh', ...f.commands, '```', '');
      if (f.locations.length) {
        out.push(`*Locations${f.totalLocations > f.locations.length ? ` (first ${f.locations.length} of ${f.totalLocations})` : ''}:*`, '');
        for (const l of f.locations.slice(0, 15)) out.push(`- ${loc(l)}`);
        if (f.locations.length > 15) out.push(`- … ${f.totalLocations - 15} more`);
        out.push('');
      }
      if (f.evidence.length) out.push('*Evidence (redacted):*', '', '```text', ...f.evidence, '```', '');
    }
  }

  const w = r.coverage.worktree;
  const h = r.coverage.history;
  const g = r.coverage.gitleaks;
  out.push('## Coverage', '');
  out.push(`- Working tree: ${w.files} files (${w.textFiles} text) scanned, ${w.binary} binary and ${w.skippedLarge} oversized skipped, ${w.untracked} untracked files checked by name.`);
  out.push(`- History: ${h.enabled ? `${h.commitsScanned}/${h.commits} commits on ${h.refs} refs, ${(h.patchBytes / 1048576).toFixed(1)} MB of patches${h.truncated ? ' (truncated)' : ''}` : 'not scanned'}.`);
  out.push(`- Gitleaks: ${g?.ran ? `ran (v${g.version}), ${g.findings} matches` : g?.mode === 'off' ? 'disabled' : g?.error || 'not run'}.`);
  out.push('', '## Limitations', '');
  for (const l of r.limitations) out.push(`- ${text(l)}`);
  out.push('', '---', '', '_Raw secret values are never included in Prepublic reports. Personal paths and emails are masked._', '');
  return out.join('\n');
}
