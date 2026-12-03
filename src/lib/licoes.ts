import type { Nivel } from "./types";

// Em que lição global (contando desde o início da trilha) cada nível começa.
// Independentes (K2, K4, NG, PreT) sempre começam do zero.
// Trilhas contínuas (T, W, E, A, I) somam 60 lições a cada nível seguinte.
export const BLOCO_INICIO: Partial<Record<Nivel, number>> = {
  // Little Kids (ainda em alfabetização): trilha contínua, LK4 segue o LK2.
  LK2: 1,
  LK4: 61,
  K2: 1,
  K4: 1,
  NG: 1,
  PreT: 1,
  T2: 1,
  T4: 61,
  T6: 121,
  T8: 181,
  W2: 1,
  W4: 61,
  W6: 121,
  W8: 181,
  W10: 241,
  W12: 301,
  E2: 1,
  E4: 61,
  E6: 121,
  A2: 1,
  A4: 61,
  A6: 121,
  I2: 1,
  I4: 61,
  I6: 121,
  F2: 1,
  F4: 61,
  F6: 121,
  J2: 1,
  J4: 61,
  J6: 121,
  C2: 1,
  C4: 61,
  C6: 121,
  // CONV ausente: conversação não tem lição.
};

// Cada bloco de 60 lições tem 10 revisões (uma a cada 6 lições), sempre
// numeradas R1..R10 dentro do próprio bloco (não continuam entre níveis).
const LICOES_POR_CICLO = 6;
const CICLOS_POR_BLOCO = 10;
export const POSICOES_POR_BLOCO = CICLOS_POR_BLOCO * (LICOES_POR_CICLO + 1); // 70
const POSICAO_R8 = 8 * (LICOES_POR_CICLO + 1); // 56

// Posição (1..70) em que a revisão N cai dentro do bloco do nível.
export function posicaoDaRevisao(n: number): number {
  return n * (LICOES_POR_CICLO + 1);
}
// Ritmo esperado: completar o nível (70 posições) em 12 meses.
export const MESES_ESPERADOS_POR_NIVEL = 12;

export function temTrackingDeLicao(nivel: string): boolean {
  return BLOCO_INICIO[nivel as Nivel] !== undefined;
}

// Aceita variações de digitação (l23, R 4, l 5) e converte pro formato
// padrão (L23, R4). Número sozinho (sem L nem R) é sempre lição — vira L23.
// O que não parece lição/revisão (HW, Extra…) passa direto.
export function normalizarLicao(valor: string): string {
  const comLetra = /^\s*([lr])\s*(\d+)\s*$/i.exec(valor);
  if (comLetra) return `${comLetra[1].toUpperCase()}${comLetra[2]}`;
  const soNumero = /^\s*(\d+)\s*$/.exec(valor);
  if (soNumero) return `L${soNumero[1]}`;
  return valor;
}

// posNoBloco: posição de 1 a 70 dentro do bloco de 60 lições do nível.
function labelDaPosicao(posNoBloco: number, blockStart: number): string {
  const cicloIndex = Math.floor((posNoBloco - 1) / (LICOES_POR_CICLO + 1));
  const offset = (posNoBloco - 1) % (LICOES_POR_CICLO + 1);
  if (offset < LICOES_POR_CICLO) {
    const licaoNoBloco = cicloIndex * LICOES_POR_CICLO + offset + 1;
    return `L${blockStart + licaoNoBloco - 1}`;
  }
  return `R${cicloIndex + 1}`;
}

function posicaoDoLabel(labelBruto: string, blockStart: number): number | null {
  const label = normalizarLicao(labelBruto);
  const mL = /^L(\d+)$/.exec(label);
  if (mL) {
    const licaoGlobal = parseInt(mL[1], 10);
    const licaoNoBloco = licaoGlobal - blockStart + 1;
    if (licaoNoBloco < 1 || licaoNoBloco > 60) return null;
    const cicloIndex = Math.floor((licaoNoBloco - 1) / LICOES_POR_CICLO);
    const offset = (licaoNoBloco - 1) % LICOES_POR_CICLO;
    return cicloIndex * (LICOES_POR_CICLO + 1) + offset + 1;
  }
  const mR = /^R(\d+)$/.exec(label);
  if (mR) {
    const revisao = parseInt(mR[1], 10);
    if (revisao < 1 || revisao > CICLOS_POR_BLOCO) return null;
    return revisao * (LICOES_POR_CICLO + 1);
  }
  return null;
}

// Maior posição (1..70) já PRATICADA no nível atual, andando do lançamento mais
// recente pro mais antigo até achar uma entrada de um nível diferente (troca).
// null se o aluno mudou de nível desde então, ou não tem nenhum lançamento
// reconhecido e praticado (HW, Extra, pendente…) neste nível.
export function maiorPosicaoAtingida(
  nivelAtual: string,
  historico: { licao: string; nivel_no_momento: string; praticado: boolean }[],
): number | null {
  const blockStart = BLOCO_INICIO[nivelAtual as Nivel];
  if (blockStart === undefined || historico.length === 0) return null;
  if (historico[0].nivel_no_momento !== nivelAtual) return null;

  let maiorPos: number | null = null;
  for (const h of historico) {
    if (h.nivel_no_momento !== nivelAtual) break;
    if (!h.praticado) continue;
    const pos = posicaoDoLabel(h.licao, blockStart);
    if (pos !== null && (maiorPos === null || pos > maiorPos)) maiorPos = pos;
  }
  return maiorPos;
}

// Calcula a lição sugerida para hoje, a partir do nível atual do aluno e do
// histórico de lições dele, do mais recente pro mais antigo (de qualquer data
// anterior). A sugestão sempre continua a partir da MAIOR lição já atingida
// neste nível — se o aluno refizer uma lição anterior, isso não "volta" a
// sugestão; ela continua de onde ele já tinha chegado. Lições com
// praticado=false (só estudo individual, ainda sem prática com a professora)
// não contam como "atingidas" — a sugestão trava nelas até serem concluídas.
export function licaoSugerida(
  nivelAtual: string,
  historico: { licao: string; nivel_no_momento: string; praticado: boolean }[],
): string {
  const blockStart = BLOCO_INICIO[nivelAtual as Nivel];
  if (blockStart === undefined) return "";
  if (historico.length === 0) return "";

  const maisRecente = historico[0];
  if (maisRecente.nivel_no_momento !== nivelAtual) {
    // Mudou de nível: começa do zero na trilha nova, sem precisar de lançamento manual.
    return labelDaPosicao(1, blockStart);
  }

  const maiorPos = maiorPosicaoAtingida(nivelAtual, historico);
  if (maiorPos === null) return maisRecente.licao;
  if (maiorPos >= POSICOES_POR_BLOCO) return maisRecente.licao;
  return labelDaPosicao(maiorPos + 1, blockStart);
}

// Quantas posições o aluno já passou da R8 no nível atual (0 = está exatamente
// na R8), ou null se ainda não chegou lá — usado pro alerta de rematrícula.
export function posicoesAlemDaR8(
  nivelAtual: string,
  historico: { licao: string; nivel_no_momento: string; praticado: boolean }[],
): number | null {
  const maiorPos = maiorPosicaoAtingida(nivelAtual, historico);
  if (maiorPos === null || maiorPos < POSICAO_R8) return null;
  return maiorPos - POSICAO_R8;
}

// Quantas posições à frente do maior progresso já registrado uma lição
// digitada precisa estar pra soar como possível engano de digitação, em vez
// de avanço legítimo (aluno que refez o nível rápido, pulou aula, etc.).
// Maior que um ciclo inteiro (6 lições + 1 revisão = 7 posições).
const SALTO_SUSPEITO = 8;

// Checagem leve, feita no momento da digitação (não bloqueia salvar — só
// avisa): pega o mesmo tipo de engano que já aconteceu de verdade (ex.:
// "R44" digitado em vez de "L44" — R44 não existe em nenhum nível, já que
// revisão só vai até R10) e saltos grandes demais em relação ao progresso
// real do aluno (ex.: uma R9/R10 isolada aparecendo quando ele só tinha
// chegado em L4/L5). Retorna null quando não há nada suspeito a avisar —
// inclusive pra valores que não são lição/revisão (HW, Extra, pendente…).
export function avisoLicao(
  nivelAtual: string,
  valorDigitado: string,
  historico: { licao: string; nivel_no_momento: string; praticado: boolean }[],
): string | null {
  const valor = valorDigitado.trim();
  if (!valor) return null;
  const blockStart = BLOCO_INICIO[nivelAtual as Nivel];
  if (blockStart === undefined) return null;

  const label = normalizarLicao(valor);
  const ehTentativaDeLicao = /^[LR]\d+$/i.test(label);
  if (!ehTentativaDeLicao) return null;

  const pos = posicaoDoLabel(label, blockStart);
  if (pos === null) {
    const mR = /^R(\d+)$/.exec(label);
    if (mR) return `${label} não existe nesse nível (revisão só vai até R${CICLOS_POR_BLOCO}).`;
    return `${label} não existe nesse nível.`;
  }

  const maiorPos = maiorPosicaoAtingida(nivelAtual, historico);
  if (maiorPos === null) return null;
  if (pos - maiorPos > SALTO_SUSPEITO) {
    return `Salto grande em relação ao progresso atual — confirma que é ${label} mesmo?`;
  }
  return null;
}

// Data (ISO) da 1ª lição registrada no nível atual — usada como estimativa de
// quando o aluno começou este nível, quando não há uma data manual informada.
export function dataInicioInferida(
  nivelAtual: string,
  historicoAscendente: { data: string; licao: string; nivel_no_momento: string }[],
): string | null {
  const doNivel = historicoAscendente.filter((h) => h.nivel_no_momento === nivelAtual);
  return doNivel.length > 0 ? doNivel[0].data : null;
}

// Quantos meses o aluno está atrasado em relação ao ritmo esperado de
// completar o nível (70 posições) em MESES_ESPERADOS_POR_NIVEL — positivo
// significa atrasado; null se não há data de início conhecida, ou se ele está
// no ritmo ou adiantado.
export function mesesDeAtraso(
  nivelAtual: string,
  dataInicioNivel: string | null,
  hojeIso: string,
  historico: { licao: string; nivel_no_momento: string; praticado: boolean }[],
): number | null {
  if (!dataInicioNivel) return null;
  const maiorPos = maiorPosicaoAtingida(nivelAtual, historico) ?? 0;
  const diasDecorridos =
    (new Date(hojeIso).getTime() - new Date(dataInicioNivel).getTime()) / 86400000;
  const mesesDecorridos = diasDecorridos / 30;
  const posEsperada = (mesesDecorridos / MESES_ESPERADOS_POR_NIVEL) * POSICOES_POR_BLOCO;
  const deficitPos = posEsperada - maiorPos;
  if (deficitPos <= 0) return null;
  return deficitPos * (MESES_ESPERADOS_POR_NIVEL / POSICOES_POR_BLOCO);
}
