'use strict';
// Silhouettes vues de dessus (nez vers le haut, repère 32 × 32), choisies selon le type d'avion.
const FORMES = {
  quadri: [36, '<path d="M16 1c1.3 0 2 1.6 2 3.5V11l13 8v2.6L18 18v7.500l4 3V30.5L16 29l-6 1.500V28.5l4-3V18L1 21.600V19l13-8V4.500C14 2.600 14.700 1 16 1z"/><path d="M6.500 14.500h2.200v4H6.500zM10.300 12h2.200v4h-2.200zM19.500 12h2.200v4h-2.200zM23.300 14.500h2.200v4h-2.200z"/>'],
  gros: [33, '<path d="M16 1c1.500 0 2.200 1.700 2.200 3.700V11L31 19.500v2.700L18.200 18.500V25l4.300 3.500V30.500L16 29l-6.500 1.500V28.500L13.800 25v-6.500L1 22.200v-2.700L13.800 11V4.700C13.800 2.700 14.500 1 16 1z"/><path d="M8.600 14h2.600v4.500H8.600zM20.800 14h2.600v4.500h-2.600z"/>'],
  jet: [28, '<path d="M16 2c1.100 0 1.700 1.500 1.700 3.300V12L29 19v2.400L17.700 18v7l3.600 2.900V30L16 28.600 10.700 30v-2.100l3.600-2.900v-7L3 21.400V19l11.300-7V5.300C14.300 3.500 14.900 2 16 2z"/>'],
  helices: [28, '<path d="M16 3c1.100 0 1.700 1.300 1.700 3V12H30v4l-12.300 1.500V25l4.300 1.500V29H10v-2.500l4.300-1.500v-7.500L2 16v-4h12.300V6c0-1.700.6-3 1.700-3z"/><path d="M8 8.500h2.400V13H8zM21.600 8.500H24V13h-2.400z"/>'],
  affaires: [25, '<path d="M16 2c.9 0 1.500 1.800 1.500 4v9L28 22v2l-10.500-2.500V23c2.300.3 3 1.200 3 2.800s-1 2.200-3 1.800V27h4.5v2.500L16 28.500l-6 1V27h4.500v.6c-2 .4-3-.2-3-1.800s.7-2.500 3-2.800v-1.500L4 24v-2l10.500-7V6c0-2.200.6-4 1.500-4z"/>'],
  leger: [23, '<path d="M14 3h4l.5 8H30v5l-11.500 1-1 8H22v3.5h-12V25h4.500l-1-8L2 16v-5h11.500z"/>'],
  helico: [28, '<path d="M16 7c2.800 0 4.500 2.600 4.500 6.500 0 3.3-1.500 5.800-3.3 6.5l-.4 7H20v2.500h-8V27h3.200l-.4-7c-1.800-.7-3.300-3.2-3.300-6.500C11.500 9.600 13.200 7 16 7z"/><path d="M3.500 3.800 5.300 2 28.500 25.2 26.700 27zM26.700 2l1.800 1.8L5.3 27 3.5 25.2z" opacity=".75"/>'],
  planeur: [30, '<path d="M15 4h2l.6 10L31 15.500V18l-13.600-.5-.6 8.500 3.200 1V29h-8v-2l3.2-1-.6-8.500L1 18v-2.500L14.400 14z"/>'],
  sol: [14, '<rect x="6" y="6" width="20" height="20" rx="5"/>']
};
function forme(a) {
  const t = String(a.t || '').toUpperCase(), c = a.category || '';
  if (c[0] === 'C' || t === 'GND') return 'sol';
  if (c === 'A7' || /^(EC|H1[2-7]|AS[356]|A109|A139|R22|R44|R66|B06|B429|S76|S92|UH|G2CA)/.test(t)) return 'helico';
  if (c === 'B1' || /^(GLID|ASK|ASW|LS[1-8]|DG[1-8]|VENT|DISC|ARCU)/.test(t)) return 'planeur';
  if (/^(A38|B74|A34|C17$|A124|IL76|K35|E3[TC]F)/.test(t)) return 'quadri';
  if (/^(AT[4-7]|DH8|SF34|JS[34]|D328|B190|E120|C130|C30J|A400|CN35|C295|BE20|B350)/.test(t)) return 'helices';
  if (/^(C25|C5[0-9]|C68|C700|CL[36]|GL[5-7E]|GLF|FA[5-8X]|F2TH|F900|E55P|E50P|E545|E550|LJ|PC24|H25|HDJT|SF50)/.test(t)) return 'affaires';
  if (c === 'A5' || /^(A30|A31[0]|A33|A35|B76|B77|B78|MD11)/.test(t)) return 'gros';
  if (c === 'A1' || /^(DR|C1[5-8]|C2[01]|P28|PA|SR2|DA[24]|AS2|M20|BE[23]|RV|ULAC|WT9|P20|TB[12]|AQUI|VIRU|C42|TBM|PC12|C208)/.test(t)) return 'leger';
  return 'jet';
}
