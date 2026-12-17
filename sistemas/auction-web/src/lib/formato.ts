/**
 * Conversões de exibição. A API manda reais, % de 0 a 100 e datas locais
 * `AAAA-MM-DDTHH:MM:SS` (sem fuso); só a tela escreve no formato brasileiro.
 * Ausente vira um traço, nunca "null" nem "NaN".
 */

export const TRACO = '—'

const ausente = (v: number | null | undefined): v is null | undefined =>
  v === null || v === undefined || Number.isNaN(v)

const formatos = new Map<string, Intl.NumberFormat>()
function fmt(chave: string, opcoes: Intl.NumberFormatOptions): Intl.NumberFormat {
  let f = formatos.get(chave)
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', opcoes)
    formatos.set(chave, f)
  }
  return f
}

/** 1234567 -> "1.234.567"; com casas, "1.234,50". */
export function numero(v: number | null | undefined, casas = 0): string {
  if (ausente(v)) return TRACO
  return fmt(`n${casas}`, { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(v)
}

/** 1234567 -> "R$ 1.234.567"; com casas = 2, "R$ 1.234.567,00". */
export function reais(v: number | null | undefined, casas = 0): string {
  if (ausente(v)) return TRACO
  return fmt(`r${casas}`, {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(v)
}

/** Compacto para eixos e resumos: "R$ 1,2 mi", "R$ 350 mil", "R$ 950". */
export function reaisCompacto(v: number | null | undefined): string {
  if (ausente(v)) return TRACO
  const sinal = v < 0 ? '−' : ''
  const a = Math.abs(v)
  if (a >= 1e9) return `${sinal}R$ ${numeroCurto(a / 1e9)} bi`
  if (a >= 1e6) return `${sinal}R$ ${numeroCurto(a / 1e6)} mi`
  if (a >= 1e3) return `${sinal}R$ ${numero(Math.round(a / 1e3))} mil`
  return `${sinal}R$ ${numero(Math.round(a))}`
}

/** 1,25 -> "1,3"; 12 -> "12"; 123,4 -> "123". */
function numeroCurto(v: number): string {
  return fmt('curto', { maximumFractionDigits: v < 100 ? 1 : 0 }).format(v)
}

/** Contagem compacta: 1234 -> "1,2 mil". Abaixo de 10 mil, inteiro: "9.876". */
export function contagemCompacta(v: number | null | undefined): string {
  if (ausente(v)) return TRACO
  if (Math.abs(v) < 10_000) return numero(v)
  if (Math.abs(v) < 1e6) return `${numeroCurto(v / 1e3)} mil`
  return `${numeroCurto(v / 1e6)} mi`
}

/** 42.345 -> "42,3%" (a API manda de 0 a 100). */
export function porcentagem(v: number | null | undefined, casas = 1): string {
  if (ausente(v)) return TRACO
  return `${fmt(`p${casas}`, { minimumFractionDigits: 0, maximumFractionDigits: casas }).format(v)}%`
}

/** 1234.5 -> "1.234,5 m²". */
export function area(v: number | null | undefined): string {
  if (ausente(v)) return TRACO
  return `${fmt('area', { maximumFractionDigits: 2 }).format(v)} m²`
}

// ---------------------------------------------------------------------------
// Datas

/**
 * "2026-12-11", "2026-12-11T10:30" ou "2026-12-11T10:30:05" -> Date na hora local.
 * (new Date("2026-12-11") leria em UTC e cairia no dia anterior no Brasil.)
 */
export function paraData(texto: string | null | undefined): Date | null {
  if (!texto) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(texto)
  if (!m) return null
  const [, a, mes, d, h = '0', min = '0', s = '0'] = m
  return new Date(Number(a), Number(mes) - 1, Number(d), Number(h), Number(min), Number(s))
}

const doisDigitos = (n: number) => String(n).padStart(2, '0')

/** "11/12/2026" */
export function data(texto: string | null | undefined): string {
  const d = paraData(texto)
  if (!d) return TRACO
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}`
}

/** "11/12" */
export function dataCurta(texto: string | null | undefined): string {
  const d = paraData(texto)
  if (!d) return TRACO
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}`
}

/** "10:30" */
export function hora(texto: string | null | undefined, comSegundos = false): string {
  const d = paraData(texto)
  if (!d) return TRACO
  const hm = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`
  return comSegundos ? `${hm}:${doisDigitos(d.getSeconds())}` : hm
}

/** "11/12/2026 10:30" (praças sem hora mostram só a data). */
export function dataHora(texto: string | null | undefined): string {
  if (!texto) return TRACO
  if (!/T|\s\d/.test(texto)) return data(texto)
  return `${data(texto)} ${hora(texto)}`
}

/** "qui, 11/12" */
export function diaDaSemana(texto: string | null | undefined): string {
  const d = paraData(texto)
  if (!d) return TRACO
  const dia = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  return `${dia}, ${dataCurta(texto)}`
}

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** Dias de calendário entre hoje e a data (negativo = já passou). */
export function diasAte(texto: string | null | undefined, agora = new Date()): number | null {
  const d = paraData(texto)
  if (!d) return null
  return Math.round((inicioDoDia(d) - inicioDoDia(agora)) / 86_400_000)
}

/** "agora", "há 3 min", "há 2 h", "ontem", "há 4 dias", "em 3 dias", "amanhã". */
export function relativo(texto: string | null | undefined, agora = new Date()): string {
  const d = paraData(texto)
  if (!d) return TRACO
  const seg = Math.round((agora.getTime() - d.getTime()) / 1000)
  const futuro = seg < 0
  const abs = Math.abs(seg)
  if (abs < 45) return futuro ? 'em instantes' : 'agora'
  if (abs < 3600) {
    const min = Math.max(1, Math.round(abs / 60))
    return futuro ? `em ${min} min` : `há ${min} min`
  }
  const dias = diasAte(texto, agora) ?? 0
  if (dias === 0 || abs < 6 * 3600) {
    const h = Math.round(abs / 3600)
    return futuro ? `em ${h} h` : `há ${h} h`
  }
  if (dias === -1) return 'ontem'
  if (dias === 1) return 'amanhã'
  if (dias < 0) return Math.abs(dias) < 60 ? `há ${Math.abs(dias)} dias` : `em ${data(texto)}`
  return dias < 60 ? `em ${dias} dias` : `em ${data(texto)}`
}

/** Segundos -> "45 s", "12 min 4 s", "1 h 3 min". */
export function duracao(segundos: number | null | undefined): string {
  if (ausente(segundos)) return TRACO
  const s = Math.max(0, Math.round(segundos))
  if (s < 60) return `${s} s`
  const h = Math.floor(s / 3600)
  const min = Math.floor((s % 3600) / 60)
  const resto = s % 60
  if (h > 0) return min > 0 ? `${h} h ${min} min` : `${h} h`
  return resto > 0 ? `${min} min ${resto} s` : `${min} min`
}

/** "1 imóvel" / "2 imóveis". */
export function plural(n: number, um: string, varios: string): string {
  return `${numero(n)} ${n === 1 ? um : varios}`
}

// ---------------------------------------------------------------------------
// Campos

/**
 * Texto digitado no formato brasileiro -> número. "1.234,56" -> 1234.56; "12,5" -> 12.5;
 * "1234.5" -> 1234.5; "1.234" -> 1234. Vazio -> null; texto que não é número -> NaN.
 */
export function textoParaNumero(texto: string): number | null {
  const limpo = texto.replace(/R\$|%|m²|\s/g, '')
  if (limpo === '') return null
  let normal: string
  if (limpo.includes(',')) normal = limpo.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(limpo)) normal = limpo.replace(/\./g, '')
  else normal = limpo
  if (!/^-?\d+(\.\d+)?$/.test(normal)) return Number.NaN
  return Number(normal)
}

/** Número -> texto do campo: 1234.5 -> "1.234,5" (com até `casas` decimais). */
export function numeroParaTexto(v: number | null | undefined, casas = 2): string {
  if (ausente(v)) return ''
  return fmt(`campo${casas}`, { maximumFractionDigits: casas }).format(v)
}

/** Valor -> texto do campo de dinheiro, sempre com as casas completas: 1500 -> "1.500,00". */
export function dinheiroParaTexto(v: number | null | undefined, casas: 0 | 2): string {
  if (ausente(v)) return ''
  return numero(v, casas)
}

/**
 * Máscara de dinheiro enquanto digita, como numa caixa registradora: os dígitos entram pela
 * direita. Com centavos, "5" -> "0,05" e "123456" -> "1.234,56"; sem centavos, "250000" ->
 * "250.000". Só zeros: digitar 0 mostra zero (zero é um valor); apagar a partir do zero deixa
 * vazio, nunca zero. `anterior` é o texto antes da tecla.
 */
export function mascaraDinheiro(texto: string, casas: 0 | 2, anterior = ''): string {
  const digitos = texto.replace(/\D/g, '')
  if (digitos === '') return ''
  const d = digitos.replace(/^0+/, '').slice(0, 13)
  if (d !== '') return dinheiroParaTexto(Number(d) / 10 ** casas, casas)
  return texto.length < anterior.length ? '' : dinheiroParaTexto(0, casas)
}
