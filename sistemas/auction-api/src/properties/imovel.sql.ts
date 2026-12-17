/**
 * Trechos de SQL do imóvel visto pela equipe, usados pela lista, pela ficha e pela porta de
 * leitura (`property-queries.ts`). Ficam num lugar só para "ativo", "repetido" e "leilão
 * encerrado" quererem dizer a mesma coisa em toda tela.
 */
import type Database from 'better-sqlite3';
import type { PropertyOrder } from '@auction/shared';
import { chave } from '../common/domain/normalize.js';
import { SOMENTE_A_VISTA_SQL } from '../common/domain/payment.js';

/** Área principal: privativa; se não houver, total; se não houver, terreno (zero = não informada). */
export const AREA_PRINCIPAL =
  'COALESCE(NULLIF(area_privativa, 0), NULLIF(area_total, 0), NULLIF(area_terreno, 0))';

/** Agora na hora local, no formato das praças. */
const AGORA_SQL = "strftime('%Y-%m-%dT%H:%M', 'now', 'localtime')";

/** Última leitura sem erro da página da Caixa (apelido `lc`). */
const LEITURA_BOA_SQL = `lc.id = (SELECT MAX(l2.id) FROM leituras_caixa l2
  WHERE l2.imovel_id = imoveis.id AND l2.erro IS NULL)`;

/**
 * Próxima praça: a da fonte ou, sem ela, a data lida na página da Caixa (a lista da Caixa não
 * publica a data; a leitura pelo botão traz "Licitação Aberta - 08/01/2027 10h00").
 */
export const PROXIMA_PRACA_SQL = `(SELECT MIN(data) FROM (
    SELECT p.data FROM pracas p WHERE p.imovel_id = imoveis.id
    UNION ALL
    SELECT json_extract(j.value, '$.data') FROM leituras_caixa lc, json_each(lc.datas) j
      WHERE ${LEITURA_BOA_SQL}
  ) WHERE data >= ${AGORA_SQL})`;

/** Colunas da última leitura da Caixa (viram `pagina_caixa` no item). */
const PAGINA_CAIXA_SQL = `
  (SELECT quando FROM leituras_caixa lc WHERE lc.imovel_id = imoveis.id ORDER BY lc.id DESC LIMIT 1) AS _caixa_quando,
  (SELECT erro FROM leituras_caixa lc WHERE lc.imovel_id = imoveis.id ORDER BY lc.id DESC LIMIT 1) AS _caixa_erro,
  NOT EXISTS(SELECT 1 FROM pracas p WHERE p.imovel_id = imoveis.id AND p.data >= ${AGORA_SQL}) AS _sem_praca_fonte`;

/** Colunas devolvidas para a tela (linha que `comoItem` transforma); a nota é a da triagem mais recente. */
export const COLUNAS_IMOVEL = `
  id, fonte, id_fonte, recorte, uf, cidade, bairro, endereco, preco, valor_avaliacao, desconto_pct,
  modalidade, tipo, categoria, area_privativa, area_terreno, area_total, link, data_fonte,
  alertas, situacao, estagio, primeira_vez, ultima_vez,
  (SELECT nota FROM triagens t WHERE t.imovel_id = imoveis.id ORDER BY t.id DESC LIMIT 1) AS nota,
  (SELECT tipo_venda FROM leiloes l WHERE l.imovel_id = imoveis.id) AS tipo_venda,
  (SELECT ocupacao FROM leiloes l WHERE l.imovel_id = imoveis.id) AS ocupacao,
  (SELECT comitente FROM leiloes l WHERE l.imovel_id = imoveis.id) AS comitente,
  ${PROXIMA_PRACA_SQL} AS proxima_praca,
  (SELECT valor FROM pracas p WHERE p.imovel_id = imoveis.id AND p.data >= ${AGORA_SQL} ORDER BY p.data LIMIT 1)
    AS proxima_praca_valor,
  (EXISTS(SELECT 1 FROM pracas p WHERE p.imovel_id = imoveis.id)
   AND NOT EXISTS(SELECT 1 FROM pracas p WHERE p.imovel_id = imoveis.id AND p.data >= ${AGORA_SQL}))
    AS leilao_encerrado,
  (SELECT financiamento FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS pg_financiamento,
  (SELECT fgts FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS pg_fgts,
  (SELECT parcelamento FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS pg_parcelamento,
  (SELECT ${SOMENTE_A_VISTA_SQL} FROM pagamento_imovel pg WHERE pg.imovel_id = imoveis.id) AS pg_somente_a_vista,
  (SELECT motivo FROM grupos_imovel g WHERE g.imovel_id = imoveis.id) AS repetido_motivo,
  (SELECT group_concat(o.fonte || '|' || o.id || '|' || COALESCE(o.link, ''), char(10))
     FROM grupos_imovel g1 JOIN grupos_imovel g2 ON g2.grupo = g1.grupo AND g2.imovel_id <> g1.imovel_id
     JOIN imoveis o ON o.id = g2.imovel_id WHERE g1.imovel_id = imoveis.id) AS outros_anuncios,
  ${PAGINA_CAIXA_SQL},
  descricao AS _descricao`;

/** Ocupação segundo a fonte (`leiloes.ocupacao`), como estado. */
export const OCUPACAO_SQL = `(SELECT CASE
    WHEN lower(COALESCE(l.ocupacao, '')) LIKE '%desocupad%' THEN 'desocupado'
    WHEN lower(COALESCE(l.ocupacao, '')) LIKE '%ocupad%' THEN 'ocupado'
    ELSE 'nao_informado' END FROM (SELECT 1) LEFT JOIN leiloes l ON l.imovel_id = imoveis.id)`;

/** Nulos sempre no fim; id desempata para a paginação ser estável. */
export const ORDENS: Record<PropertyOrder, string> = {
  desconto: 'desconto_pct IS NULL, desconto_pct DESC, id',
  preco: 'preco IS NULL, preco ASC, id',
  area_terreno: 'area_terreno IS NULL, area_terreno DESC, id',
  recente: 'primeira_vez DESC, id DESC',
  leilao: 'proxima_praca IS NULL, proxima_praca ASC, id',
  entrada:
    '(SELECT MAX(t.id) FROM triagens t WHERE t.imovel_id = imoveis.id) DESC, id DESC',
};

/** Ocultos por padrão: anúncio repetido de outro portal e leilão já encerrado. */
export const FILTRO_REPETIDOS =
  'NOT EXISTS(SELECT 1 FROM grupos_imovel g WHERE g.imovel_id = imoveis.id AND g.grupo <> imoveis.id)';
export const FILTRO_ENCERRADOS = `NOT (EXISTS(SELECT 1 FROM pracas p WHERE p.imovel_id = imoveis.id)
  AND NOT EXISTS(SELECT 1 FROM pracas p WHERE p.imovel_id = imoveis.id AND p.data >= ${AGORA_SQL}))`;

/** Função `chave()` no SQL: comparação sem acento e sem maiúscula, igual ao Python. */
export function registrarChave(db: Database.Database): void {
  db.function('chave', { deterministic: true }, (t: unknown) =>
    chave(typeof t === 'string' ? t : t == null ? '' : JSON.stringify(t)),
  );
}
