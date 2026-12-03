import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { getGradeSemana } from "@/lib/grade.functions";
import { getUltimasLicoesNumeradasPorAluno } from "@/lib/cadastros.functions";
import { segundaDaSemana, toISODate } from "@/lib/date-utils";
import { NIVEIS, ROTULO_GRUPO, grupoDoNivel, type GrupoCalendario } from "@/lib/types";

export const Route = createFileRoute("/admin/relatorios_/lista-alunos")({
  component: ListaAlunosPage,
});

const GRUPOS: GrupoCalendario[] = ["kids", "teens", "adultos"];

function ListaAlunosPage() {
  const getFn = useServerFn(getGradeSemana);
  const { data } = useQuery({
    queryKey: ["grade-semana", "relatorio-lista-alunos"],
    queryFn: () => getFn({ data: { dataSegunda: toISODate(segundaDaSemana()) } }),
  });

  const getUltimasLicoesFn = useServerFn(getUltimasLicoesNumeradasPorAluno);
  const { data: ultimasLicoes } = useQuery({
    queryKey: ["ultimas-licoes-numeradas-por-aluno"],
    queryFn: () => getUltimasLicoesFn(),
  });

  const alunos = useMemo(() => (data?.alunos ?? []).filter((a) => a.ativo), [data]);

  const niveisComAlunos = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const a of alunos) contagem.set(a.nivel, (contagem.get(a.nivel) ?? 0) + 1);
    return NIVEIS.filter((n) => contagem.has(n)).map((n) => ({
      nivel: n as string,
      total: contagem.get(n) ?? 0,
    }));
  }, [alunos]);

  // Começa vazio: a lista só aparece depois que ela clica no que quer imprimir.
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());

  function alternar(nivel: string) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(nivel)) next.delete(nivel);
      else next.add(nivel);
      return next;
    });
  }

  function selecionarGrupo(grupo: GrupoCalendario) {
    setSelecionados(
      new Set(niveisComAlunos.filter((n) => grupoDoNivel(n.nivel) === grupo).map((n) => n.nivel)),
    );
  }

  const lista = useMemo(() => {
    const ordem = new Map<string, number>(NIVEIS.map((n, i) => [n, i]));
    return alunos
      .filter((a) => selecionados.has(a.nivel))
      .sort(
        (a, b) =>
          (ordem.get(a.nivel) ?? 999) - (ordem.get(b.nivel) ?? 999) ||
          a.nome.localeCompare(b.nome, "pt-BR"),
      );
  }, [alunos, selecionados]);

  return (
    <main className="max-w-3xl mx-auto px-4 py-6 print:max-w-none print:p-0">
      <div className="print:hidden">
        <Link
          to="/admin/relatorios"
          className="text-sm text-muted-foreground underline mb-4 inline-block"
        >
          ← Voltar a Relatórios
        </Link>
        <h1 className="text-2xl font-semibold mb-1">Lista de alunos pra imprimir</h1>
        <p className="text-sm text-muted-foreground mb-4">
          Clique nos níveis que quer na lista — nome, livro e última lição de cada aluno ativo.
        </p>

        {!data ? (
          <p className="text-muted-foreground text-sm">Carregando…</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 mb-3">
              <button
                type="button"
                onClick={() => setSelecionados(new Set(niveisComAlunos.map((n) => n.nivel)))}
                className="rounded-md border border-border px-3 py-1 text-sm hover:bg-accent"
              >
                Todos
              </button>
              {GRUPOS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => selecionarGrupo(g)}
                  className="rounded-md border border-border px-3 py-1 text-sm hover:bg-accent"
                >
                  {ROTULO_GRUPO[g]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelecionados(new Set())}
                className="rounded-md border border-border px-3 py-1 text-sm text-muted-foreground hover:bg-accent"
              >
                Limpar
              </button>
            </div>

            <div className="flex flex-wrap gap-2 mb-5">
              {niveisComAlunos.map(({ nivel, total }) => {
                const ativo = selecionados.has(nivel);
                return (
                  <button
                    key={nivel}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => alternar(nivel)}
                    className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                      ativo
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-accent"
                    }`}
                  >
                    {nivel} <span className="opacity-70 font-normal">({total})</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={lista.length === 0}
              onClick={() => window.print()}
              className="mb-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Imprimir{lista.length > 0 ? ` (${lista.length} alunos)` : ""}
            </button>
          </>
        )}
      </div>

      {lista.length > 0 && (
        <section>
          <h2 className="hidden print:block text-lg font-semibold mb-2">Lista de alunos</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-foreground text-left">
                <th className="py-1.5 pr-4 font-semibold">Nome</th>
                <th className="py-1.5 pr-4 font-semibold w-28">Livro</th>
                <th className="py-1.5 font-semibold w-36">Última lição</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id} className="border-b border-border break-inside-avoid">
                  <td className="py-1 pr-4">{a.nome}</td>
                  <td className="py-1 pr-4">{a.nivel}</td>
                  <td className="py-1">{ultimasLicoes?.[a.id] ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
