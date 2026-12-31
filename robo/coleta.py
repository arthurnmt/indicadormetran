"""Lê as cotações públicas, monta o retrato do dia e grava cifrado em dados/.

O registro do GitHub Actions é público: este robô só escreve no log o nome da
fonte e se a leitura deu certo, nunca o preço.
"""
import base64, datetime as dt, json, os, re, sys, time
from statistics import mean
import requests
from bs4 import BeautifulSoup
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRT = dt.timezone(dt.timedelta(hours=-3))
AGORA = dt.datetime.now(BRT)
UA = {"User-Agent": "indicadormetran/1.0 (painel particular; +https://github.com/arthurnmt/indicadormetran)",
      "Accept-Language": "pt-BR,pt;q=0.9"}
SCOT = "https://www.scotconsultoria.com.br/cotacoes/"
CDD = "https://cotacaododia.com/"
CONAB = "https://portaldeinformacoes.conab.gov.br/downloads/arquivos/"
MILHETO = "https://www.milhosoja.com.br/goias/preco-do-milheto-goias-go-cotacao-do-dia/"
# Praças do sul goiano no entorno de Piracanjuba, Morrinhos e Cromínia.
SUL = ["Piracanjuba", "Morrinhos", "Cromínia", "Goiatuba", "Caldas Novas", "Itumbiara", "Pontalina",
       "Bela Vista de Goiás", "Indiara", "Jandaia"]
VIZINHOS = {"GO", "DF", "MG", "MT", "MS", "TO"}


def num(t):
    m = re.search(r"-?\d[\d.]*(?:,\d+)?", str(t).replace("−", "-"))
    return float(m.group().replace(".", "").replace(",", ".")) if m else None


def data(t):
    m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", t)
    return f"{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}" if m else None


def faixa(v, a, b, nome):
    if v is None or not a <= v <= b:
        raise ValueError(f"{nome}: valor ausente ou fora da faixa esperada")
    return v


def baixa(url, cod=None):
    for tent in range(2):
        try:
            r = requests.get(url, headers=UA, timeout=60)
            r.raise_for_status()
            if cod:
                return r.content.decode(cod)
            r.encoding = r.apparent_encoding if r.encoding in (None, "ISO-8859-1") else r.encoding
            return r.text
        except requests.RequestException:
            if tent:
                raise
            time.sleep(8)


def tabelas(html):
    out = []
    for t in BeautifulSoup(html, "html5lib").find_all("table"):
        out.append([[re.sub(r"\s+", " ", c.get_text(" ", strip=True)) for c in tr.find_all(["td", "th"])]
                    for tr in t.find_all("tr")])
    return out


def acha(tabs, titulo):
    for t in tabs:
        topo = " ".join(" ".join(l) for l in t[:2])
        if re.search(titulo, topo, re.I):
            return t, data(topo)
    raise ValueError(f"tabela não encontrada: {titulo}")


def linha(t, ini):
    for l in t:
        if l and l[0].startswith(ini):
            return l
    raise ValueError(f"linha não encontrada: {ini}")


# ---------- fontes ----------
def scot_boi(d, html):
    t, ref = acha(tabelas(html), r"Mercado F[ií]sico")
    go, sul, sp = linha(t, "GO Goi"), linha(t, "GO Reg"), linha(t, "SP Barretos")
    base = next((num(c) for c in go[3:6] if re.match(r"^[-−]\d", c)), None)
    vista = {k: faixa(num(l[1]), 150, 900, "boi") for k, l in (("go", go), ("sul", sul), ("sp", sp))}
    prazo = {k: faixa(num(l[2]), 150, 900, "boi") for k, l in (("go", go), ("sul", sul), ("sp", sp))}
    d["scot_boi"] = dict(ref=ref, vista=vista, prazo=prazo, base_pct=base,
                         base_rs=round(vista["go"] - vista["sp"], 2))
    c, refc = acha(tabelas(html), r"Boi China")
    d["boi_china"] = dict(ref=refc, valor=faixa(num(linha(c, "Goiás")[1]), 150, 900, "china"))


def scot_reposicao(d, html):
    tabs = tabelas(html)
    out = {}
    for sexo, tit, cats in (
        ("macho", r"MACHO NELORE", [("Boi magro", 375), ("Garrote", 300), ("Bezerro de ano", 240), ("Desmama", 195)]),
        ("femea", r"F[ÊE]MEA NELORE", [("Vaca boiadeira", 330), ("Novilha", 270), ("Bezerra de ano", 210), ("Desmama", 180)])):
        t, ref = acha(tabs, tit)
        v = [num(x) for x in linha(t, "GO")[1:13]]
        out["ref"] = ref
        out[sexo] = [dict(nome=n, peso=p, cab=faixa(v[i*3], 500, 15000, n), kg=v[i*3+1], troca=v[i*3+2])
                     for i, (n, p) in enumerate(cats)]
    d["reposicao"] = out


def scot_futuro(d, html):
    t, ref = acha(tabelas(html), r"MERCADO FUTURO")
    cab = next(l for l in t if l and l[0].startswith("Futuros"))
    datas = [c for c in cab if re.match(r"\d{1,2}/\w{3}", c)]
    out = [dict(venc=l[0], ant=num(l[1]), ajuste=faixa(num(l[2]), 150, 900, "futuro"), abertos=int(num(l[3]) or 0))
           for l in t if l and re.match(r"^[A-Z][a-z]{2}/\d{2}$", l[0])]
    if not out:
        raise ValueError("futuro sem vencimentos")
    d["futuro"] = dict(ref=ref, dia=datas[-1] if datas else None, contratos=out)


def scot_graos(d, html):
    t, ref = acha(tabelas(html), r"MILHO")
    def preco(cid, uf_):
        uf = ""
        for l in t:
            if len(l) >= 3:
                uf = l[0] or uf
                if l[1] == cid and uf == uf_:
                    return faixa(num(l[2]), 15, 250, "milho")
        raise ValueError("milho sem " + cid)
    d["milho_scot"] = dict(ref=ref, rio_verde=preco("Rio Verde", "GO"), lucas=preco("Lucas do Rio Verde", "MT"))


def pracas(d, chave, html, lo, hi):
    ref = data(re.search(r"\((\d\d/\d\d/\d{4})\)", html)[1])
    ls = []
    for t in tabelas(html):
        if t and t[0] and t[0][0].upper().startswith("CIDADE"):
            ls = [(l[0], faixa(num(l[1]), lo, hi, chave)) for l in t[1:] if len(l) > 1 and num(l[1])]
            break
    if not ls:
        raise ValueError("sem cidades")
    v = [p for _, p in ls]
    s = [p for c, p in ls if c in SUL]
    d.setdefault("pracas", {})[chave] = dict(
        ref=ref, cidades=ls, media=round(mean(v), 2), n=len(v), min=min(v), max=max(v),
        sul=round(mean(s), 2) if s else None, n_sul=len(s))


# O Notícias Agrícolas e o DadoAgro recusam robôs (403): estas duas só rodam em leitura assistida.
def agrobrazil(d, html, link):
    txt = re.sub(r"\s+", " ", BeautifulSoup(html, "html.parser").get_text(" "))
    p = re.search(r"Goiás \(GO\):(.*?)(?:Mato Grosso \(MT\)|Minas Gerais \(MG\)|Pará \(PA\)|São Paulo \(SP\)|📲|$)", txt)[1]
    precos = [num(x) for x in re.findall(r"R\$ ?([\d.,]+)/@", p)]
    esc = re.search(r"média semanal de ([\d,]+) dias", p) or re.search(r"([\d,]+) dias", p)
    ref = data(re.search(r"Publicado em ([\d/]+)", txt)[1])
    d["agrobrazil"] = dict(ref=ref, link=link, escala=faixa(num(esc[1]), .5, 40, "escala"),
                           preco=next((x for x in precos if x and 150 <= x <= 900), None),
                           semanal="média semanal" in p)


def ifag(d, cat, html):
    ls = []
    for t in tabelas(html):
        for l in t[1:]:
            if len(l) >= 5 and num(l[2]) and re.search(r"IFAG", l[-1]):
                ls.append((re.sub(r"\s*GO$", "", l[0]).strip(), faixa(num(l[2]), 500, 15000, cat), data(" ".join(l[3:]))))
    if not ls:
        raise ValueError("ifag vazio")
    d.setdefault("ifag", {})[cat] = dict(media=round(mean(p for _, p, _ in ls), 2), n=len(ls), min=min(p for _, p, _ in ls),
                                         max=max(p for _, p, _ in ls), ref=max(x for *_, x in ls if x), cidades=[l[:2] for l in ls])


def milheto(d, html):
    txt = re.sub(r"\s+", " ", BeautifulSoup(html, "html.parser").get_text(" "))
    d["milheto"] = dict(ref=data(re.search(r"Preço de referência de hoje, ([\d/]+)", txt)[1]),
                        valor=faixa(num(re.search(r"Preço hoje do Milheto: R\$ ?([\d.,]+)", txt)[1]), 10, 250, "milheto"))


def conab_linhas(txt):
    ls = [[c.strip() for c in l.split(";")] for l in txt.splitlines() if l.strip()]
    return [dict(zip(ls[0], l)) for l in ls[1:] if len(l) == len(ls[0])]


def por_tonelada(r):
    v = float(r["valor_unidade_comercializacao"].replace(",", "."))
    u = r["unidade_comercializacao"].lower().replace(",00", "").replace(" ", "")
    f = {"t": 1, "kg": 1000, "50kg": 20, "25kg": 40, "40kg": 25, "60kg": 1000 / 60}.get(u)
    return v * f if f else None


def conab_insumos(d, txt):
    idx = lambda r: int(r["ano"]) * 12 + int(r["mes"])
    hoje = AGORA.year * 12 + AGORA.month
    linhas = [r for r in conab_linhas(txt) if r["uf"] in VIZINHOS and r["mes"].isdigit()]
    out = {}
    for ch, prod, cl, lo, hi in (("ureia", "UREIA", r"^NÃO INFORMADO$", 1200, 9000),
                                 ("map", "MAP", r"11-52", 2000, 12000),
                                 ("ssp", "SUPERFOSFATO SIMPLES", r".", 800, 7000),
                                 ("ureia_pecuaria", "UREIA", r"PECU", 1500, 12000)):
        ult = {}
        for r in linhas:
            if r["produto"] == prod and re.search(cl, r["classificao_produto"]):
                v = por_tonelada(r)
                if v and lo <= v <= hi and (r["nom_municipio"] not in ult or idx(r) > ult[r["nom_municipio"]][0]):
                    ult[r["nom_municipio"]] = (idx(r), v, r["uf"])
        jan = 12 if ch == "ureia_pecuaria" else 4
        rec = {c: x for c, x in ult.items() if hoje - x[0] <= jan}
        go = {c: x for c, x in rec.items() if x[2] == "GO"}
        uso = go or rec
        if not uso:
            continue
        m = max(x[0] for x in uso.values())
        out[ch] = dict(valor=round(mean(x[1] for x in uso.values()), 2), n=len(uso), goias=bool(go),
                       locais=sorted(c.title().replace("-Go", "").replace("-Mg", " MG").replace("-Mt", " MT").replace("-Df", " DF")
                                     .replace("-Ms", " MS").replace("-To", " TO").replace(" Do ", " do ").replace(" De ", " de ").replace(" Da ", " da ") for c in uso),
                       ref=f"{(m-1)//12}-{(m-1)%12+1:02d}", regiao=round(mean(x[1] for x in rec.values()), 2), n_regiao=len(rec))
    if not out:
        raise ValueError("conab sem insumos")
    d["conab"] = out


def conab_caroco(d, txt):
    ult = {}
    for r in conab_linhas(txt):
        if r["uf"] == "GO" and r["produto"] == "CAROCO DE ALGODAO" and "RECEBIDO" in r["nivel_comercializacao"]:
            f = "-".join(reversed(r["data_inicial_final_semana"][-10:].split("-")))
            k = r["nom_regiao_imediata"]
            if k not in ult or f > ult[k][0]:
                ult[k] = (f, float(r["vlr_produto_kg"].replace(",", ".")) * 1000)
    lim = (AGORA.date() - dt.timedelta(days=45)).isoformat()
    rec = {k: v for k, v in ult.items() if v[0] >= lim}
    v = [faixa(x[1], 200, 5000, "caroço") for x in rec.values()]
    if not v:
        raise ValueError("caroço sem dado recente")
    d["caroco"] = dict(valor=round(mean(v), 2), n=len(v), min=min(v), max=max(v), ref=max(x[0] for x in rec.values()), locais=sorted(rec))


# Preço recebido pelo produtor em cada região de Goiás, última semana de cada uma (até 21 dias).
def conab_semana(d, txt):
    sul = re.compile(r"Piracanjuba|Itumbiara|Morrinhos|Caldas Novas|Goiatuba")
    lim, out = (AGORA.date() - dt.timedelta(days=21)).isoformat(), {}
    for ch, prod, kg, lo, hi in (("boi", "BOI", 15, 150, 900), ("milho", "MILHO", 60, 15, 250), ("sorgo", "SORGO GRANIFERO", 60, 10, 250)):
        ult = {}
        for r in conab_linhas(txt):
            if r["uf"] == "GO" and r["produto"] == prod and "RECEBIDO" in r["nivel_comercializacao"]:
                f = "-".join(reversed(r["data_inicial_final_semana"][-10:].split("-")))
                k = r["nom_regiao_imediata"]
                un = r["unidade_medida"].replace(" ", "").lower()
                v = float((r["vlr_unidade_medida"] if un == f"{kg}kg" else r["vlr_produto_kg"]).replace(",", ".")) * (1 if un == f"{kg}kg" else kg)
                if f >= lim and (k not in ult or f > ult[k][0]):
                    ult[k] = (f, faixa(v, lo, hi, ch))
        if ult:
            su = [x for k, x in ult.items() if sul.search(k)]
            s = [v for _, v in su]
            out[ch] = dict(ref=max(f for f, _ in ult.values()), media=round(mean(v for _, v in ult.values()), 2), n=len(ult),
                           sul=round(mean(s), 2) if s else None, n_sul=len(s),
                           ref_sul=max(f for f, _ in su) if su else None, locais=sorted(ult))
    if not out:
        raise ValueError("conab sem semana recente")
    d["conab_semana"] = out


def pecuaria(d, html):
    for t in tabelas(html):
        cab = next((l for l in t if "GO" in l), None)
        if cab:
            l = next(x for x in t if x and re.match(r"\d\d/\d\d/\d{4}", x[0]))
            d["pecuaria"] = dict(ref=data(l[0][:10]), valor=faixa(num(l[cab.index("GO")]), 150, 900, "boi"))
            return
    raise ValueError("sem coluna GO")


# ---------- cifra ----------
def cifra(obj, destino):
    pub = serialization.load_pem_public_key(open(f"{RAIZ}/robo/publica.pem", "rb").read())
    k, iv = AESGCM.generate_key(256), os.urandom(12)
    b = lambda x: base64.b64encode(x).decode()
    corpo = AESGCM(k).encrypt(iv, json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(), None)
    kc = pub.encrypt(k, padding.OAEP(padding.MGF1(hashes.SHA256()), hashes.SHA256(), None))
    json.dump(dict(k=b(kc), iv=b(iv), d=b(corpo)), open(destino, "w"))


def grava(d):
    nome = d["gerado"][:10] + "-" + d["gerado"][11:16].replace(":", "")
    cifra(d, f"{RAIZ}/dados/{nome}.json")
    dias = sorted(f[:-5] for f in os.listdir(f"{RAIZ}/dados") if re.match(r"\d{4}-\d\d-\d\d-\d{4}\.json$", f))
    json.dump(dict(dias=dias, leitura=d["gerado"]), open(f"{RAIZ}/dados/indice.json", "w"))


def main():
    d = dict(gerado=AGORA.isoformat(timespec="minutes"))
    falhas = []

    def tenta(nome, f):
        try:
            f()
            print("ok    ", nome)
        except Exception as e:
            falhas.append(nome)
            print("falhou", nome, type(e).__name__, str(e)[:160] if isinstance(e, (ValueError, requests.RequestException)) else "")
        time.sleep(2)

    tenta("Scot, boi gordo", lambda: scot_boi(d, baixa(SCOT + "boi-gordo/")))
    tenta("Scot, reposição", lambda: scot_reposicao(d, baixa(SCOT + "reposicao/")))
    tenta("Scot, mercado futuro", lambda: scot_futuro(d, baixa(SCOT + "mercado-futuro/")))
    tenta("Scot, milho", lambda: scot_graos(d, baixa(SCOT + "graos/")))
    for ch, sl, lo, hi in (("boi", "boi-gordo", 150, 900), ("milho", "milho", 15, 250), ("sorgo", "sorgo", 10, 250),
                           ("farelo", "farelo-de-soja", 600, 6000)):
        tenta(f"Cotação do Dia, {ch}", lambda ch=ch, sl=sl, lo=lo, hi=hi: pracas(d, ch, baixa(f"{CDD}{sl}/goias/"), lo, hi))

    tenta("MilhoSoja, milheto", lambda: milheto(d, baixa(MILHETO)))
    tenta("Conab, insumos", lambda: conab_insumos(d, baixa(CONAB + "PrecosInsumosMensalMunicipio.txt", "cp1252")))
    semanal = {}
    def regioes():
        if "t" not in semanal:
            semanal["t"] = baixa(CONAB + "PrecosSemanalRegiaoImediata.txt", "cp1252")
        return semanal["t"]
    tenta("Conab, caroço de algodão", lambda: conab_caroco(d, regioes()))
    tenta("Conab, boi, milho e sorgo", lambda: conab_semana(d, regioes()))
    tenta("Pecuária.com.br, boi", lambda: pecuaria(d, baixa("https://www.pecuaria.com.br/cotacoes.php")))
    d["falhas"] = falhas
    if len(d) <= 2:
        sys.exit("nenhuma fonte foi lida; nada gravado")
    grava(d)
    print("fontes com falha:", len(falhas))


if __name__ == "__main__":
    main()
