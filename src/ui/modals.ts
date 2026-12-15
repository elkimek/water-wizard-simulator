import type { SessionGrade } from '../core/types.ts';

export function formatCharge(ucL: number): string {
  const abs = Math.abs(ucL);
  const sign = ucL < -0.0001 ? '−' : ucL > 0.0001 ? '+' : '';
  if (abs >= 100) return `${sign}${abs.toFixed(0)} µC/L`;
  if (abs >= 1) return `${sign}${abs.toFixed(2)} µC/L`;
  return `${sign}${(abs * 1000).toFixed(1)} nC/L`;
}

export function openReportModal(grade: SessionGrade, phase: 'playing' | 'win' | 'loss', hasCw = true) {
  const modal = document.getElementById('report-modal')!;
  document.getElementById('report-title')!.textContent =
    phase === 'win' ? '✨ Lesson Mastered!' : '📋 Lab Audit Report';
  const cwText = !hasCw
    ? 'N/A (1-Vessel Mode)'
    : grade.metCwDisposal
    ? '✓ Responsibly Buried'
    : '✕ Needs Burial';
  document.getElementById('report-body')!.innerHTML = `
    <div class="report-score">
      <div class="big-grade">${grade.letter}</div>
      <div>Score: <strong>${grade.score}/100</strong></div>
    </div>
    <div class="report-grid">
      <div class="report-item"><span>NET BLESSED WATER</span><strong>${formatCharge(grade.bwUcL)}</strong></div>
      <div class="report-item"><span>ION SPECIES</span><strong>${grade.species}</strong></div>
      <div class="report-item"><span>PURITY</span><strong>${grade.purity}%</strong></div>
      <div class="report-item"><span>SHELF LIFE</span><strong>${grade.shelfLifeMonths} Months</strong></div>
      <div class="report-item"><span>CURSED WATER</span><strong>${cwText}</strong></div>
      <div class="report-item"><span>SAFETY &amp; HARVEST</span><strong>${grade.shocks} Shocks · ${grade.arcs} Arcs · ${grade.backwashEvents} Backwash</strong></div>
    </div>
  `;
  modal.hidden = false;
}

export function openDiodeModal() {
  const modal = document.getElementById('diode-modal');
  const img = document.getElementById('diode-pcb-img') as HTMLImageElement | null;
  if (img && !img.getAttribute('src') && img.dataset.src) {
    img.src = img.dataset.src;
  }
  if (modal) modal.hidden = false;
}

export function closeDiodeModal() {
  const modal = document.getElementById('diode-modal');
  if (modal) modal.hidden = true;
}
