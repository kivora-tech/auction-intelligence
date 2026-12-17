/**
 * Regra da agenda diária dos jobs de coleta. Pura: recebe o relógio, não lê nada.
 *
 * Regra do projeto: no máximo uma coleta por dia por recorte. A agenda dispara a partir do
 * horário; se a máquina estava desligada no horário, dispara assim que a API voltar no mesmo dia.
 * Qualquer execução do dia (pela agenda, pela tela ou pela linha de comando, ok ou com erro)
 * conta como "já rodou hoje": falha não vira repetição a cada minuto.
 */

const HORARIO = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function horarioValido(horario: string): boolean {
  return HORARIO.test(horario);
}

/** Hoje (data local de `agora`) no horário dado. */
function horarioDoDia(horario: string, agora: Date): Date {
  const m = HORARIO.exec(horario);
  if (!m) throw new Error(`horário inválido: ${horario}`);
  const d = new Date(agora);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
}

/** Começo do dia local de `agora` (00:00). */
export function inicioDoDia(agora: Date): Date {
  const d = new Date(agora);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** A agenda deve disparar agora? */
export function estaNaHora(
  horario: string,
  agora: Date,
  rodouHoje: boolean,
): boolean {
  return (
    !rodouHoje && agora.getTime() >= horarioDoDia(horario, agora).getTime()
  );
}

/** Próximo disparo previsto (null se a agenda está desligada). */
export function proximaExecucao(
  horario: string,
  agora: Date,
  rodouHoje: boolean,
  ativo: boolean,
): Date | null {
  if (!ativo) return null;
  const hoje = horarioDoDia(horario, agora);
  if (!rodouHoje)
    return hoje.getTime() >= agora.getTime() ? hoje : new Date(agora);
  const amanha = new Date(hoje);
  amanha.setDate(amanha.getDate() + 1);
  return amanha;
}
