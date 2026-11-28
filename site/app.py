import os
import re
import sqlite3
import subprocess
import sys


def _garantir_dependencias():
    """Garante que MarkupSafe e Flask estejam instalados e compatíveis."""
    for tentativa in range(2):
        try:
            import markupsafe  # noqa: F401
            import flask  # noqa: F401
            return
        except SystemError:
            # Fallback para Python de pré-lançamento (ex.: 3.15) onde _speedups C falha
            for mod in [k for k in sys.modules if k == "markupsafe" or k.startswith("markupsafe.")]:
                del sys.modules[mod]
            sys.modules["markupsafe._speedups"] = None
            import markupsafe  # noqa: F401
            import flask  # noqa: F401
            return
        except ModuleNotFoundError as err:
            if tentativa == 1:
                raise RuntimeError(
                    f"Dependência ausente ({err.name}). Execute 'iniciar.bat' ou rode: "
                    f"pip install -r requirements.txt"
                ) from err
            req = os.path.join(os.path.dirname(os.path.abspath(__file__)), "requirements.txt")
            print("Instalando dependências necessárias (Flask e MarkupSafe)...")
            try:
                if os.path.exists(req):
                    subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", req])
                else:
                    subprocess.check_call([sys.executable, "-m", "pip", "install", "Flask>=3.0", "MarkupSafe>=3.0.3"])
            except Exception as install_err:
                raise RuntimeError(
                    "Não foi possível instalar Flask/MarkupSafe automaticamente. "
                    "Dê dois cliques em 'iniciar.bat' ou rode 'pip install -r requirements.txt' no terminal."
                ) from install_err


_garantir_dependencias()

from flask import (Flask, render_template, request, redirect, url_for,
                   flash, send_from_directory, abort, Response)

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "troque-esta-chave")
os.makedirs(app.instance_path, exist_ok=True)
DB = os.path.join(app.instance_path, "site.db")
DOWNLOADS = os.path.join(app.static_folder, "downloads")

MENU = [("inicio", "Início"), ("extensoes", "Extensões"),
        ("configurar", "Configurar"), ("reclamacoes", "Reclamações")]

# Coloque os .zip em static/downloads/ com estes nomes.
EXTENSOES = [
    {"id": "Cognify", "nome": "Cognify", "versao": "3.0.0",
     "arquivo": "Cognify.zip",
     "resumo": "Letras maiores, régua de leitura com áudio, tirar cor, modo calmo, teclado virtual e ajuda de IA.",
     "recursos": ["Tipo, tamanho e espaço da letra (Lexend, Atkinson ou OpenDyslexic)",
                  "Régua de leitura com áudio e controle de velocidade da voz",
                  "Modo calmo (para animações e suaviza cores) e tirar a cor da tela",
                  "Teclado virtual na tela com acentos (inclusive na Nova Guia)",
                  "Notificação de abas abertas com aviso acima de 8 abas",
                  "IA integrada (sem chave), Gemini, OpenAI ou IA do Chrome para resumir, simplificar e melhorar textos"]},
]


def db():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    con.execute("""CREATE TABLE IF NOT EXISTS reclamacoes(
        id INTEGER PRIMARY KEY, criado TEXT DEFAULT CURRENT_TIMESTAMP,
        nome TEXT, contato TEXT, extensao TEXT, tipo TEXT, mensagem TEXT)""")
    return con


@app.context_processor
def globais():
    return {"MENU": MENU}


@app.route("/")
def inicio():
    return render_template("index.html")


@app.route("/extensoes")
def extensoes():
    for e in EXTENSOES:
        e["pronto"] = os.path.exists(os.path.join(DOWNLOADS, e["arquivo"]))
    return render_template("extensoes.html", extensoes=EXTENSOES)


@app.route("/baixar/<id>")
def baixar(id):
    e = next((x for x in EXTENSOES if x["id"] == id), None)
    if not e or not os.path.exists(os.path.join(DOWNLOADS, e["arquivo"])):
        flash("Este arquivo ainda não foi publicado. Tente de novo mais tarde.", "erro")
        return redirect(url_for("extensoes"))
    return send_from_directory(DOWNLOADS, e["arquivo"], as_attachment=True)


@app.route("/testar")
def testar():
    return redirect(url_for("inicio") + "#testar")


@app.route("/teste/popup")
def teste_popup():
    arq = os.path.join(app.static_folder, "extensao", "popup.html")
    with open(arq, encoding="utf-8") as f:
        html = f.read()
    base = url_for("static", filename="extensao/")
    shim = url_for("static", filename="teste/chrome-shim.js")
    tag = '<base href="%s"><script src="%s" data-role="popup"></script>' % (base, shim)
    html = re.sub(r"(<meta charset[^>]*>)", lambda m: m.group(1) + tag, html, count=1)
    return Response(html, mimetype="text/html")


@app.route("/configurar")
def configurar():
    return render_template("configurar.html")


@app.route("/reclamacoes", methods=["GET", "POST"])
def reclamacoes():
    if request.method == "POST":
        msg = request.form.get("mensagem", "").strip()
        if len(msg) < 10:
            flash("Conte um pouco mais: escreva pelo menos 10 letras na mensagem.", "erro")
            return render_template("reclamacoes.html", extensoes=EXTENSOES, f=request.form)
        with db() as con:
            con.execute("INSERT INTO reclamacoes(nome,contato,extensao,tipo,mensagem) VALUES(?,?,?,?,?)",
                        (request.form.get("nome", "")[:80], request.form.get("contato", "")[:120],
                         request.form.get("extensao", "")[:40], request.form.get("tipo", "")[:20], msg[:2000]))
        flash("Mensagem enviada. Obrigado por nos ajudar a melhorar.", "ok")
        return redirect(url_for("reclamacoes"))
    return render_template("reclamacoes.html", extensoes=EXTENSOES, f={})


@app.route("/admin/reclamacoes")
def admin():
    if request.args.get("chave") != os.environ.get("ADMIN_KEY", "admin"):
        abort(404)
    with db() as con:
        linhas = con.execute("SELECT * FROM reclamacoes ORDER BY id DESC").fetchall()
    return render_template("admin.html", linhas=linhas)


if __name__ == "__main__":
    app.run(debug=True)
