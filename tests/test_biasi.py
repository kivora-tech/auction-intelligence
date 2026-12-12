"""Fonte Biasi Leilões: leitura do lote, lotes de um leilão, leilões abertos e coleta de um estado.
Sem rede (páginas salvas em 11/12/2026)."""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from captacao.adaptadores.fontes.biasi import (FonteBiasi, _endereco, _matricula, interpretar_lote, leiloes_abertos,
                                              lotes_do_leilao)
from captacao.aplicacao.portas import ErroDeFonte
from captacao.dominio import pagamento as P

AQUI = os.path.dirname(__file__)


def _ler(nome):
    with open(os.path.join(AQUI, "amostras", nome), encoding="utf-8") as f:
        return f.read()


SANTANDER = _ler("biasi_lote_santander_sorocaba.html")    # lote 66024, praça única, dados estruturados
ITAU = _ler("biasi_lote_2leilao_itau.html")               # lote 65705, 2º leilão, descrição em texto corrido
DIRETA = _ler("biasi_lote_venda_direta.html")             # lote 61113, venda direta (envio de proposta)
LEILAO = _ler("biasi_leilao_4380.html")
INICIO = _ler("biasi_inicio.html")
BASE = "https://www.biasileiloes.com.br"


class Lote(unittest.TestCase):
    def test_lote_santander_com_campos_estruturados(self):
        im = interpretar_lote(SANTANDER)
        self.assertEqual((im.fonte, im.id_fonte, im.uf, im.cidade, im.bairro), ("biasi", "66024", "SP", "SOROCABA", "Jardim do Paço"))
        self.assertEqual(im.endereco, "Rua Luiz Fornaziero, 123")
        self.assertEqual((im.preco, im.tipo, im.modalidade), (96640.0, "apartamento", "Extrajudicial"))
        self.assertEqual(im.area_privativa, 44.85)
        self.assertIsNone(im.valor_avaliacao)        # "valor alvo do banco" não é avaliação
        self.assertEqual(im.link, f"{BASE}/lotes/66024/apartamento-jardim-do-paco-sorocaba-sp")
        L = im.leilao
        self.assertEqual((L.leilao, L.lote, L.comitente, L.leiloeiro), ("4450", "026", "Banco Santander", "Biasi Leilões"))
        self.assertEqual((L.ocupacao, L.matricula, L.cartorio), ("ocupado", "222.993", "1³ CRI DE SOROCABA"))
        self.assertEqual(L.incremento, 1000.0)
        self.assertEqual([(p.numero, p.data, p.valor) for p in L.pracas], [(1, "2026-12-15T11:00", 96640.0)])
        self.assertEqual([d.tipo for d in L.documentos][:1], ["edital"])
        self.assertTrue(L.documentos[0].url.startswith("https://cdn-biasi.blueintra.com/file/"))

    def test_descricao_tem_condicoes_observacoes_e_valor_alvo(self):
        im = interpretar_lote(SANTANDER)
        self.assertIn("Crédito Imobiliário", im.descricao)
        self.assertIn("AÇÃO JUDICIAL - INDENIZATÓRIA", im.descricao)
        self.assertIn("Valor alvo do Banco para Venda: R$ 120.800,00", im.descricao)
        self.assertNotIn("Dê seu lance", im.descricao)
        c = P.consolidar(P.extrair(im.descricao, "anuncio"))
        self.assertEqual(c["financiamento"]["valor"], "permitido")

    def test_segundo_leilao_com_descricao_em_texto_corrido(self):
        im = interpretar_lote(ITAU)
        self.assertEqual((im.id_fonte, im.cidade, im.bairro, im.endereco), ("65705", "RIBEIRAO PRETO", "Parque dos Bandeirantes", "Rua João Nutti, 1846"))
        self.assertEqual((im.preco, im.tipo, im.area_privativa), (487190.64, "apartamento", 88.79))
        L = im.leilao
        self.assertEqual((L.comitente, L.ocupacao, L.matricula), ("Itaú Unibanco", "ocupado", "176.707"))
        self.assertEqual(L.cartorio, "2º Oficial de Registro de Imóveis de Ribeirão Preto/SP")
        self.assertEqual([(p.numero, p.data, p.valor) for p in L.pracas],
                         [(1, "2026-12-08T14:00", None), (2, "2026-12-15T14:00", 487190.64)])
        self.assertEqual(sorted(d.tipo for d in L.documentos), ["edital", "matricula"])
        self.assertIn("À vista no prazo de 24 horas", im.descricao)

    def test_venda_direta_terreno_em_hectares(self):
        im = interpretar_lote(DIRETA)
        self.assertEqual((im.id_fonte, im.cidade, im.bairro, im.tipo, im.modalidade), ("61113", "SOROCABA", "Brigadeiro Tobias", "terreno", "Venda direta"))
        self.assertEqual(im.endereco, "Avenida Francisco Roldão Sanches")
        self.assertEqual((im.preco, im.area_terreno), (781880.0, 35540.0))
        self.assertEqual((im.leilao.ocupacao, im.leilao.matricula), ("desocupado", "235.734"))

    def test_pagina_sem_lote_vira_erro(self):
        with self.assertRaises(ErroDeFonte):
            interpretar_lote("<html><title>Página não encontrada</title></html>")


class FormatosVistosNaColetaReal(unittest.TestCase):
    """Variações achadas na 1ª coleta de SP (12/12/2026), em trechos reduzidos das páginas."""
    def test_matricula_estruturada_sem_span(self):
        corpo = "<p><strong>Matrícula: </strong>24.606</p><p><strong>Cartório de Registro: </strong>CRI DE TAUBATE</p>"
        self.assertEqual(_matricula(corpo, ""), ("24.606", "CRI DE TAUBATE"))

    def test_matricula_no_texto(self):
        casos = {
            "o imóvel matriculado sob nº 1.998 do Oficial de Registro de Imóveis e Anexos da Comarca de Bertioga/SP, com área":
                ("1.998", "Oficial de Registro de Imóveis e Anexos da Comarca de Bertioga/SP"),
            "O imóvel matriculado sob nº 128.898 do Oficial de Registro de Imóveis de Araçatuba/SP , com propriedade":
                ("128.898", "Oficial de Registro de Imóveis de Araçatuba/SP"),
            "191,43 m² de área construída. Matrícula(s): 2.210. Cartório: CRI DE OURINHOS. Inscrição da Prefeitura: 7":
                ("2.210", "CRI DE OURINHOS"),
            "Imóvel objeto da Matrícula nº 176.707 do 2º Oficial de Registro de Imóveis de Ribeirão Preto/SP. Inscrição":
                ("176.707", "2º Oficial de Registro de Imóveis de Ribeirão Preto/SP"),
        }
        for texto, esperado in casos.items():
            with self.subTest(texto=texto[:30]):
                self.assertEqual(_matricula("", texto), esperado)

    def test_endereco_que_termina_so_na_uf(self):
        titulo = "Casa - Jardim Bopiranga - Itanhaém/SP"
        pagina = (f'<meta property="og:description" content="{titulo}. Rua Angelina Picheli, 179, Jardim Bopiranga, SP. '
                  'Lance mínimo R$ 272.850,00." />')
        self.assertEqual(_endereco(pagina, titulo), ("Rua Angelina Picheli, 179", "Jardim Bopiranga", "Itanhaém", "SP"))

    def test_cidade_pelo_titulo_sem_tracos(self):
        titulo = "Casa no Jardim Paulista em Santa Fé do Sul/SP"
        self.assertEqual(_endereco("", titulo)[2:], ("Santa Fé do Sul", "SP"))


class Listagens(unittest.TestCase):
    def test_lotes_do_leilao_com_estado_pelo_endereco(self):
        lotes = lotes_do_leilao(LEILAO)
        self.assertEqual([(l["id"], l["uf"]) for l in lotes],
                         [("63762", "GO"), ("65705", "SP"), ("65706", "MG"), ("65707", "SC"), ("65712", "SP")])
        self.assertEqual(lotes[1]["caminho"], "/lotes/65705/apartamento-no-condominio-queluc-iii-parque-dos-bandeirantes-ribeirao-preto-sp")

    def test_leiloes_abertos_da_pagina_inicial(self):
        leiloes = leiloes_abertos(INICIO)
        self.assertEqual(len(leiloes), 24)
        self.assertIn("/leilao/4450/grande-leilao-de-imoveis-194-oportunidades-em-diversos-estados-do-brasil-confira-e-aproveite", leiloes)

    def test_pagina_inicial_sem_leiloes_vira_erro(self):
        with self.assertRaises(ErroDeFonte):
            leiloes_abertos("<html></html>")


class ClienteFalso:
    def __init__(self, paginas):
        self.paginas, self.pedidos = paginas, []

    def baixar(self, url, usar_cache=True, sob_demanda=False):
        self.pedidos.append(url)
        if url in self.paginas:
            return self.paginas[url]
        if "/leilao/" in url:
            return b"<html>leilao sem lotes</html>"
        raise ErroDeFonte(f"o site respondeu 404 para {url}")


class Coleta(unittest.TestCase):
    def cliente(self, **extra):
        return ClienteFalso({f"{BASE}/": INICIO.encode(),
                             f"{BASE}/leilao/4380/2-leilao-05-imoveis-residenciais-em-sp-sc-e-go-confira-e-aproveite": LEILAO.encode(),
                             f"{BASE}/lotes/65705/apartamento-no-condominio-queluc-iii-parque-dos-bandeirantes-ribeirao-preto-sp": ITAU.encode(),
                             **extra})

    def test_coleta_sp_so_pede_lotes_do_estado(self):
        cli = self.cliente()
        c = FonteBiasi(cli).coletar("SP")
        self.assertEqual([im.id_fonte for im in c.imoveis], ["65705"])
        self.assertTrue(any("65712" in u for u in cli.pedidos))           # SP: pedido (e falhou)
        self.assertFalse(any("/lotes/63762/" in u for u in cli.pedidos))  # GO: nem é pedido
        self.assertFalse(c.completa)            # lote não lido não pode ser marcado como saído
        self.assertEqual(len(c.avisos), 1)

    def test_arquivo_de_um_lote(self):
        c = FonteBiasi(ClienteFalso({})).coletar("SP", SANTANDER.encode(), "lote.html")
        self.assertEqual([im.id_fonte for im in c.imoveis], ["66024"])
        with self.assertRaises(ErroDeFonte):
            FonteBiasi(ClienteFalso({})).coletar("RJ", SANTANDER.encode(), "lote.html")

    def test_importar_por_link(self):
        url = f"{BASE}/lotes/66024/apartamento-jardim-do-paco-sorocaba-sp"
        f = FonteBiasi(ClienteFalso({url: SANTANDER.encode()}))
        self.assertTrue(f.aceita_url(url))
        self.assertTrue(f.aceita_url("https://biasileiloes.com.br/lotes/66024/apartamento-jardim-do-paco-sorocaba-sp"))
        self.assertFalse(f.aceita_url(f"{BASE}/leilao/4450/grande-leilao"))
        self.assertEqual(f.importar_url(url).id_fonte, "66024")


if __name__ == "__main__":
    unittest.main()
