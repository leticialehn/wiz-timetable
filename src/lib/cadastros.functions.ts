import { createServerFn } from "@tanstack/react-start";
import { capitalizarNome } from "./utils";
import { NIVEIS, type SituacaoAluno } from "./types";

function validarNivel(nivel: string): string {
  if (!NIVEIS.includes(nivel as (typeof NIVEIS)[number])) {
    throw new Error(`Nível inválido. Use um destes: ${NIVEIS.join(", ")}.`);
  }
  return nivel;
}

async function admin() {
  // Story 1.2: exige sessão antes de qualquer acesso ao banco.
  const { requireAuthenticated } = await import("./auth.server");
  await requireAuthenticated();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

// -------- Professoras --------

export const criarProfessora = createServerFn({ method: "POST" })
  .inputValidator((data: { nome: string; cor: string }) => data)
  .handler(async ({ data }) => {
    // Story 1.3: cadastro é config da escola — só secretaria.
    const { requireRole } = await import("./auth.server");
    await requireRole(["secretaria"]);
    const sb = await admin();
    const { error } = await sb.from("professoras").insert({ nome: data.nome, cor: data.cor });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const atualizarProfessora = createServerFn({ method: "POST" })
  .inputValidator((data: { id: string; nome: string; cor: string; coordenadora: boolean }) => data)
  .handler(async ({ data }) => {
    // Story 1.3: secretaria-only.
    const { requireRole } = await import("./auth.server");
    await requireRole(["secretaria"]);
    const sb = await admin();
    const { error } = await sb
      .from("professoras")
      .update({
        nome: data.nome,
        cor: data.cor,
        coordenadora: data.coordenadora,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removerProfessora = createServerFn({ method: "POST" })
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    // Story 1.3: secretaria-only.
    const { requireRole } = await import("./auth.server");
    await requireRole(["secretaria"]);
    const sb = await admin();
    const { error } = await sb.from("professoras").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------- Alunos --------

export const criarAluno = createServerFn({ method: "POST" })
  .inputValidator((data: { nome: string; nivel: string }) => data)
  .handler(async ({ data }) => {
    // Story 1.3: secretaria-only.
    const { requireRole } = await import("./auth.server");
    await requireRole(["secretaria"]);
    const sb = await admin();
    const { data: novoAluno, error } = await sb
      .from("alunos")
      .insert({ nome: capitalizarNome(data.nome), nivel: validarNivel(data.nivel) })
      .select("id")
      .single();
    if (error || !novoAluno) throw new Error(error?.message ?? "Erro ao criar aluno");
    return { ok: true, id: novoAluno.id };
  });

export const atualizarAluno = createServerFn({ method: "POST" })
  .inputValidator(
    (data: {
      id: string;
      nome: string;
      nivel: string;
      ativo: boolean;
      situacao?: SituacaoAluno;
      dataInicioNivel: string | null;
      dataNascimento: string | null;
      // Opcionais: só as telas que de fato editam contrato/créditos mandam
      // esses campos — as demais (reativar aluno, editar nome/nível pela
      // grade) não mexem neles.
      contratoInicio?: string | null;
      contratoFim?: string | null;
      creditos?: number | null;
    }) => data,
  )
  .handler(async ({ data }) => {
    // Story 1.3: secretaria-only.
    const { requireRole } = await import("./auth.server");
    await requireRole(["secretaria"]);
    const sb = await admin();
    const { data: atual } = await sb.from("alunos").select("nivel").eq("id", data.id).single();
    // Trocou de nível: a data de início manual era do livro anterior, não vale
    // mais — some sozinha (o próximo lançamento de lição já marca o início do
    // novo nível automaticamente).
    const mudouNivel = atual !== null && atual.nivel !== data.nivel;
    // situacao manda no ativo, não o contrário — "matriculado" força ativo=true,
    // qualquer outra situação força ativo=false. Chamadas antigas que só mandam
    // `ativo` (sem `situacao`) continuam funcionando: matriculado quando ativo,
    // "cancelado" como motivo padrão quando inativo.
    const situacao: SituacaoAluno = data.situacao ?? (data.ativo ? "matriculado" : "cancelado");
    const ativo = situacao === "matriculado";
    const { error } = await sb
      .from("alunos")
      .update({
        nome: capitalizarNome(data.nome),
        nivel: validarNivel(data.nivel),
        ativo,
        situacao,
        data_inicio_nivel: mudouNivel ? null : data.dataInicioNivel,
        data_nascimento: data.dataNascimento,
        ...(data.contratoInicio !== undefined ? { contrato_inicio: data.contratoInicio } : {}),
        ...(data.contratoFim !== undefined ? { contrato_fim: data.contratoFim } : {}),
        ...(data.creditos !== undefined ? { creditos: data.creditos } : {}),
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Última lição registrada de cada aluno (de qualquer nível/data), pra exibir
// na lista de alunos. Pagina pra não cair no limite de 1000 linhas do
// Supabase conforme aulas_licoes for crescendo.
async function ultimaLicaoPorAluno(
  aceita: (licao: string) => boolean,
): Promise<Record<string, string>> {
  const sb = await admin();
  const { buscarTodasAsLinhas } = await import("./supabase-paginacao.server");
  const linhas = await buscarTodasAsLinhas<{ aluno_id: string; licao: string }>(
    async (inicio, fim) => {
      const { data, error } = await sb
        .from("aulas_licoes")
        .select("aluno_id,licao,data,periodo,parte")
        .order("data", { ascending: false })
        .order("periodo", { ascending: false })
        .order("horario_especifico", { ascending: false })
        .order("parte", { ascending: false })
        .range(inicio, fim);
      return { data: data as { aluno_id: string; licao: string }[] | null, error };
    },
  );
  const resultado: Record<string, string> = {};
  for (const l of linhas) {
    if (!(l.aluno_id in resultado) && aceita(l.licao)) resultado[l.aluno_id] = l.licao;
  }
  return resultado;
}

export const getUltimasLicoesPorAluno = createServerFn({ method: "GET" }).handler(
  async (): Promise<Record<string, string>> => ultimaLicaoPorAluno(() => true),
);

// Igual à de cima, mas só considera lições numeradas (L223, R7…) — ignora
// Extra, HW e qualquer outro valor livre. Usada na lista de alunos pra imprimir.
export const getUltimasLicoesNumeradasPorAluno = createServerFn({ method: "GET" }).handler(
  async (): Promise<Record<string, string>> =>
    ultimaLicaoPorAluno((licao) => /^[LR]\d+$/i.test(licao.trim())),
);

// Story 5.2: soft-delete — antes fazia um DELETE de verdade, que apagava em
// cascata toda a presença/notas/lições do aluno pra sempre. Agora só marca
// ativo=false + situacao="removido", preservando o histórico acadêmico
// (decisão do owner, 2026-09-18).
export const removerAluno = createServerFn({ method: "POST" })
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    // Story 1.3: secretaria-only.
    const { requireRole } = await import("./auth.server");
    await requireRole(["secretaria"]);
    const sb = await admin();
    const { error } = await sb
      .from("alunos")
      .update({ ativo: false, situacao: "removido" })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
