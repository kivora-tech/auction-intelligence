"""Fonte: Biasi Leilões (biasileiloes.com.br), leilões e vendas diretas de bancos (Santander, Itaú,
Sicoob, Rodobens...), em geral imóveis retomados por alienação fiduciária.

Coleta de um estado (recorte = UF), só com pedidos GET pelo ClienteWeb (robots.txt, ritmo, cópia local).
robots.txt e termos de uso sem impedimento (relatorios/2026-11-15-mapa-de-fontes.md, conferido de novo
em 11/12/2026):
1. a página inicial lista os leilões abertos (/leilao/<n>/<nome>);
2. a página de cada leilão traz, num seletor, TODOS os lotes dele (/lotes/<id>/<nome>), e o nome do lote
   termina na cidade e na UF ("...-sorocaba-sp"): só os lotes do estado são pedidos;
3. a página do lote é lida (preço, praças, ocupação, matrícula, cartório, condições de pagamento, PDFs).
O sitemap tem ~20 mil lotes, quase todos encerrados: não é usado.

"Valor alvo do banco" não é avaliação: vai para a descrição, e valor_avaliacao fica vazio.
"""
import html as htmlmod
import re
from datetime import datetime
from typing import Callable, List, Optional
from urllib.parse import urlsplit

from ...aplicacao.portas import Coleta, ErroDeFonte
from ...dominio.modelo import DadosLeilao, DocumentoFonte, ImovelCaptado, Praca
from ...dominio.normaliza import chave, numero_br, sem_acento
from .caixa import UFS

FONTE = "biasi"
BASE = "https://www.biasileiloes.com.br"
HOSTS = ("www.biasileiloes.com.br", "biasileiloes.com.br")
RE_LOTE = re.compile(r"^/lotes/(\d+)/([a-z0-9-]+)/?$")
RE_LEILAO = re.compile(r'href="(/leilao/(\d+)/[a-z0-9-]+)"')
# palavra no título -> tipo (vocabulário do classifica.py); a ordem importa
TIPOS = [("apartamento", "apartamento"), ("apto", "apartamento"), ("cobertura", "apartamento"),
         ("sobrado", "sobrado"), ("casa", "casa"), ("terreno", "terreno"), ("lote", "terreno"),
         ("gleba", "gleba"), ("sala", "sala"), ("loja", "loja"), ("galpao", "galpao"), ("barracao", "galpao"),
         ("predio", "predio"), ("edificio", "predio"), ("chacara", "imovel rural"), ("sitio", "imovel rural"),
         ("fazenda", "imovel rural"), ("imovel rural", "imovel rural"), ("area rural", "imovel rural"),
         ("vaga", "vaga de garagem"), ("box", "vaga de garagem"), ("imovel comercial", "comercial"),
         ("salao", "salao"), ("imovel", "outros")]
NAO_IMOVEL = ("veicul", "automove", "moto", "caminh", "carro", "maquin", "equipament", "materia", "sucata",
              "semovent", "eletro", "informatica", "mobiliario", "joia", "embarca", "trator", "onibus")
DOCUMENTOS = [("edital", "edital"), ("matricula", "matricula"), ("laudo", "laudo"), ("avaliacao", "laudo")]


# ------------------------------------------------------------------ leitura
def _texto(frag: str) -> str:
    frag = re.sub(r"(?is)<script.*?</script>|<style.*?</style>", " ", frag or "")
    frag = re.sub(r"(?i)<br\s*/?>|</p>|</li>", " | ", frag)
    t = re.sub(r"\s+", " ", htmlmod.unescape(re.sub(r"<[^>]+>", " ", frag))).strip(" |")
    return re.sub(r"(\s*\|\s*)+", " | ", t)


def _dinheiro(texto: str) -> Optional[float]:
    m = re.search(r"R\$\s*([\d.]+,\d{2})", texto or "")
    return numero_br(m.group(1)) if m else None


def _meta(pagina: str, prop: str) -> str:
    m = re.search(r'<meta property="' + prop + r'" content="([^"]*)"', pagina)
    return htmlmod.unescape(m.group(1)).strip() if m else ""


def _campo(pagina: str, rotulo: str) -> str:
    """Campo estruturado "<strong>Rótulo: </strong><span>valor</span>" (nem todo lote tem)."""
    m = re.search(r"<strong>\s*" + rotulo + r"\s*:?\s*</strong>\s*(?:<span>)?(.*?)(?:</span>|</p>|<br)", pagina, re.S | re.I)
    return _texto(m.group(1)) if m else ""


def _matricula(corpo: str, texto: str) -> tuple:
    """(matrícula, cartório): campo estruturado ou, se não houver, o que a descrição diz."""
    mat, cart = _campo(corpo, "Matr[íi]cula"), _campo(corpo, "Cart[óo]rio de Registro")
    if mat:
        return mat, cart
    m = re.search(r"(?:Matr[íi]cula(?:\(s\))?\s*:?\s*(?:n[º°o.]*)?|matriculad[oa]\s+sob\s+(?:o\s+)?n[º°o.]*)"
                  r"\s*(\d[\d.]*\d)(?:\s+d[oa]\s+(.+?)\s*[.,;](?:\s|$))?", texto, re.I)
    if not m:
        return "", ""
    cart = (m.group(2) or "").strip()
    if not cart:
        c = re.search(r"Cart[óo]rio\s*:\s*(.+?)\.(?:\s|$)", texto[m.end():m.end() + 200], re.I)
        cart = c.group(1).strip() if c else ""
    return m.group(1), cart


def _area(texto: str, nome: str) -> Optional[float]:
    m = re.search(r"[áa]rea\s+(?:de\s+)?" + nome + r"\s*:?\s*(?:de\s+)?([\d.,]+)\s*(m²|m2|hectares?|ha)\b", texto, re.I)
    if not m:
        return None
    v = numero_br(m.group(1))
    return round(v * 10000, 2) if v is not None and m.group(2).lower().startswith("h") else v


def _pracas(caixa_lance: str, preco: Optional[float], agora: str) -> List[Praca]:
    """Datas do quadro de lance. O valor só é mostrado para a praça atual (o "Lance Inicial")."""
    datas = [(int(n), f"{a}-{mth}-{d}T{h}:{mi}") for n, d, mth, a, h, mi in
             re.findall(r"(\d)\s*[º°]\s*Leil[ãa]o\s+dia\s+(\d{2})/(\d{2})/(\d{4})\s*às\s*(\d{2})h(\d{2})", caixa_lance)]
    if not datas:
        datas = [(1, f"{a}-{mth}-{d}T{h}:{mi}") for d, mth, a, h, mi in
                 re.findall(r"Data:\s*(\d{2})/(\d{2})/(\d{4})\s*às\s*(\d{2})h(\d{2})", caixa_lance)][:1]
    if not datas:
        return []
    atual = next((n for n, dt in datas if dt >= agora), datas[-1][0])
    return [Praca(numero=n, data=dt, valor=preco if n == atual else None) for n, dt in datas]


def _endereco(pagina: str, titulo: str) -> tuple:
    """(endereço, bairro, cidade, UF) pela descrição curta: "<título>. Rua X, 12, Bairro, Cidade/UF. Lance..."."""
    desc = _meta(pagina, "og:description")
    resto = desc[len(titulo):].lstrip(". ") if desc.startswith(titulo) else ""
    linha = re.split(r"\.\s+(?:Lance|Leil)|…", resto)[0].strip(" .")
    partes = [p.strip() for p in linha.split(",") if p.strip()]
    m = re.match(r"(.+)/([A-Z]{2})$", partes[-1]) if partes else None
    if m and len(partes) >= 2:
        return ", ".join(partes[:-2]), partes[-2], m.group(1).strip(), m.group(2)
    t = re.search(r"\s([^-]+?)/([A-Z]{2})\s*$", titulo)       # cidade/UF pelo título ("... - Itanhaém/SP")
    t_cidade = re.sub(r"^.*\s(?:em|-)\s+", "", t.group(1)).strip() if t else ""
    if partes and len(partes) >= 3 and t and partes[-1] == t.group(2):   # "Rua X, 179, Bairro, SP": sem cidade
        return ", ".join(partes[:-2]), partes[-2], t_cidade, t.group(2)
    pedacos = [p.strip() for p in titulo.split(" - ")]
    return "", pedacos[-2] if len(pedacos) >= 3 else "", t_cidade, (t.group(2) if t else "")


def _tipo(titulo: str) -> str:
    t = chave(titulo.split(" - ")[0])
    return next((v for k, v in TIPOS if re.search(r"\b" + k, t)), "outros")


def interpretar_lote(pagina: str, url: str = "", hoje: Optional[str] = None) -> ImovelCaptado:
    """Lê a página de um lote. Campo obrigatório ausente: ErroDeFonte."""
    canon = (re.search(r'<link rel="canonical" href="([^"]+)"', pagina) or [None, url])[1] or ""
    m = RE_LOTE.match(urlsplit(canon).path)
    cab = htmlmod.unescape((re.search(r"<title>(.*?)</title>", pagina, re.S) or [None, ""])[1])
    mt = re.match(r"\s*(.+?)\s*\|\s*Lote\s+(\w+)\s*\|", cab)
    if not (m and mt):
        raise ErroDeFonte("página da Biasi sem endereço do lote ou título (formato mudou?)")
    id_lote, titulo, num_lote = m.group(1), mt.group(1).strip(), mt.group(2)
    endereco, bairro, cidade, uf = _endereco(pagina, _meta(pagina, "og:title") or titulo)
    if uf not in UFS or not cidade:
        raise ErroDeFonte(f"lote {id_lote} da Biasi sem cidade/UF reconhecível (formato mudou?)")

    limpa = re.sub(r"(?is)<script.*?</script>|<style.*?</style>", " ", pagina)
    i = limpa.find("fa-calendar")
    caixa_lance = _texto(limpa[i:i + 4000]) if i >= 0 else ""
    preco = _dinheiro((re.search(r"Lance Inicial\s*-\s*R\$\s*[\d.,]+", caixa_lance) or [""])[0])
    incremento = _dinheiro((re.search(r"Incremento M[íi]nimo\s*-\s*R\$\s*[\d.,]+", caixa_lance) or [""])[0])
    agora = (hoje and datetime.strptime(hoje, "%d/%m/%Y").strftime("%Y-%m-%dT00:00")) or datetime.now().strftime("%Y-%m-%dT%H:%M")
    pracas = _pracas(caixa_lance, preco, agora)

    j = limpa.find("Informações sobre o Lote")
    bloco = re.search(r'<div class="panel-body col-md-6 col-sm-12 mt-4">(.*?)</div>', limpa[j:], re.S) if j >= 0 else None
    corpo = bloco.group(1) if bloco else ""
    texto = _texto(corpo)
    pagamento = re.search(r">\s*Forma de pagamento\s*</p>\s*</div>\s*<div class=\"panel-body\"[^>]*>(.*?)</div>", limpa, re.S)
    alvo = re.search(r"Valor alvo do Banco[^<]*", limpa)
    partes = [titulo + ".", texto]
    if pagamento:
        partes.append("Formas de pagamento oferecidas pelo vendedor: " + _texto(pagamento.group(1)))
    if alvo:
        partes.append(_texto(alvo.group(0)))
    descricao = " | ".join(p for p in partes if p)[:6000]

    matricula, cartorio = _matricula(corpo, texto)
    situacao = chave((re.search(r'class="situacao-label">([^<]*)<', limpa) or [None, ""])[1])
    ocupacao = "desocupado" if "desocupado" in situacao else "ocupado" if "ocupado" in situacao else ""
    comitente = htmlmod.unescape((re.search(r'alt="Logo de ([^"]*)"', limpa) or [None, ""])[1]).strip()
    leilao_nome = chave(_texto((re.search(r'<a class="azul-Biasi" href="/leilao/[^"]*">(.*?)</a>', limpa, re.S) or [None, ""])[1]))
    if "Envio de Proposta" in caixa_lance or "venda direta" in leilao_nome:
        modalidade = "Venda direta"
    elif re.search(r"\bjudicial\b", leilao_nome) or re.search(r"vara|tribunal|justi[çc]a", comitente, re.I):
        modalidade = "Judicial"
    else:
        modalidade = "Extrajudicial"
    docs = []
    for href, rot in re.findall(r'<a[^>]+href="(https://[^"]+)"[^>]*>\s*<div class="file-center">.*?<span>([^<]+)</span>', limpa, re.S):
        t = next((v for k, v in DOCUMENTOS if k in chave(htmlmod.unescape(rot))), None)
        if t:
            docs.append(DocumentoFonte(tipo=t, url=htmlmod.unescape(href), rotulo=htmlmod.unescape(rot).strip()))
    lei = DadosLeilao(
        tipo_venda=modalidade, leilao=(re.search(r'id="bid" value="(\d+)"', limpa) or [None, ""])[1], lote=num_lote,
        comitente=comitente, leiloeiro="Biasi Leilões", ocupacao=ocupacao, matricula=matricula, cartorio=cartorio,
        incremento=incremento, pracas=pracas, documentos=docs)
    privativa = numero_br(re.sub(r"m²|m2", "", _campo(corpo, "Área Privativa"))) or _area(texto, "privativa")
    return ImovelCaptado(
        fonte=FONTE, id_fonte=id_lote, uf=uf, cidade=sem_acento(cidade).upper(), bairro=bairro, endereco=endereco,
        preco=preco, valor_avaliacao=None, desconto_pct=None, modalidade=modalidade, tipo=_tipo(titulo),
        area_privativa=privativa, area_terreno=_area(texto, "(?:de\\s+)?terreno"), area_total=_area(texto, "total"),
        descricao=descricao, link=canon, data_fonte=hoje or datetime.now().strftime("%d/%m/%Y"), leilao=lei)


def leiloes_abertos(pagina: str) -> List[str]:
    """Caminhos dos leilões listados na página inicial, na ordem e sem repetir."""
    vistos, saida = set(), []
    for caminho, n in RE_LEILAO.findall(pagina):
        if n not in vistos:
            vistos.add(n)
            saida.append(caminho)
    if not saida:
        raise ErroDeFonte("a página inicial da Biasi não listou nenhum leilão (formato mudou?)")
    return saida


def lotes_do_leilao(pagina: str) -> List[dict]:
    """Todos os lotes do leilão pelo seletor da página: [{id, caminho, uf, nome}]."""
    vistos, saida = set(), []
    for ident, caminho in re.findall(r'<option value="(\d+)" data-url="(/lotes/\d+/[a-z0-9-]+)"', pagina):
        if ident in vistos:
            continue
        vistos.add(ident)
        nome = caminho.rsplit("/", 1)[-1]
        uf = nome.rsplit("-", 1)[-1].upper()
        saida.append({"id": ident, "caminho": caminho, "uf": uf if uf in UFS else "", "nome": nome})
    return saida


def _parece_imovel(nome: str) -> bool:
    n = nome.replace("-", " ")
    return not any(p in n for p in NAO_IMOVEL)


# ------------------------------------------------------------------ adaptador
class FonteBiasi:
    """Adaptador da porta FonteDeImoveis (e importação por link) para a Biasi Leilões."""
    nome = FONTE
    rotulo = "Biasi Leilões"
    descricao = "Leilões e vendas diretas de bancos (Santander, Itaú, Sicoob...) da Biasi Leilões, lidos do site"

    def __init__(self, cliente, relatar: Callable[[str], None] = None):
        self.cliente = cliente
        self._relatar = relatar or (lambda msg: None)

    def recortes(self) -> List[str]:
        return sorted(UFS)

    def aceita_url(self, url: str) -> bool:
        p = urlsplit(url or "")
        return p.scheme == "https" and p.netloc in HOSTS and bool(RE_LOTE.match(p.path))

    def importar_url(self, url: str) -> ImovelCaptado:
        if not self.aceita_url(url):
            raise ErroDeFonte("link não é de um lote da Biasi Leilões")
        endereco = BASE + urlsplit(url).path
        return interpretar_lote(self.cliente.baixar(endereco).decode("utf-8", "replace"), endereco)

    def coletar(self, recorte: str, arquivo: Optional[bytes] = None, nome_arquivo: str = "",
                limite: Optional[int] = None) -> Coleta:
        uf = recorte.upper()
        if uf not in UFS:
            raise ErroDeFonte(f"recorte inválido para a Biasi: {recorte} (use a sigla do estado)")
        if arquivo is not None:
            im = interpretar_lote(arquivo.decode("utf-8", "replace"), nome_arquivo)
            if im.uf != uf:
                raise ErroDeFonte(f"o lote é de {im.uf}, não de {uf}")
            return Coleta(imoveis=[im], recorte=uf, origem=nome_arquivo or "arquivo enviado")
        origem = f"{BASE}/"
        leiloes = leiloes_abertos(self.cliente.baixar(origem).decode("utf-8", "replace"))
        completa, avisos, candidatos, vistos = not limite, [], [], set()
        for caminho in leiloes:
            try:
                lotes = lotes_do_leilao(self.cliente.baixar(BASE + caminho).decode("utf-8", "replace"))
            except ErroDeFonte as e:
                avisos.append(f"{BASE}{caminho}: {e}")
                completa = False          # leilão não lido: os lotes dele não podem ser marcados como saídos
                continue
            for l in lotes:
                if l["uf"] == uf and l["id"] not in vistos and _parece_imovel(l["nome"]):
                    vistos.add(l["id"])
                    candidatos.append(l)
        self._relatar(f"  Biasi {uf}: {len(leiloes)} leilões abertos, {len(candidatos)} lotes no estado")
        if limite:
            candidatos = candidatos[:limite]
        imoveis, fora = [], 0
        for i, l in enumerate(candidatos, start=1):
            url = BASE + l["caminho"]
            try:
                im = interpretar_lote(self.cliente.baixar(url).decode("utf-8", "replace"), url)
                if im.uf == uf:
                    imoveis.append(im)
                else:
                    fora += 1
            except ErroDeFonte as e:
                avisos.append(f"{url}: {e}")
                completa = False          # lote não lido não pode ser marcado como saído
            if i % 25 == 0:
                self._relatar(f"  {i}/{len(candidatos)} lotes lidos")
        if candidatos and not imoveis:
            raise ErroDeFonte("nenhum lote da Biasi pôde ser lido (o formato do site mudou?)")
        if fora:
            self._relatar(f"  Biasi {uf}: {fora} lotes de outro estado ignorados")
        return Coleta(imoveis=imoveis, recorte=uf, origem=origem, avisos=avisos, completa=completa)

    def descrever_modalidade(self, modalidade: str) -> Optional[str]:
        m = (modalidade or "").lower()
        if m == "extrajudicial":
            return ("Leilão extrajudicial pela Biasi: em geral imóvel retomado por banco (alienação fiduciária, "
                    "lei 9.514/97). Hipótese; confirme no edital.")
        if m == "venda direta":
            return "Venda direta pela Biasi: o vendedor recebe propostas até a data limite. Confirme as regras no edital."
        if m == "judicial":
            return "Leilão judicial pela Biasi: confira no edital a vara, as praças e as dívidas do imóvel."
        return None
