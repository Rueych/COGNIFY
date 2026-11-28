# Site Foco – extensões de acessibilidade para leitura

## Como rodar (Windows)
Dê dois cliques em `iniciar.bat`. Ele cria um ambiente virtual (.venv) isolado,
instala as dependências e inicia o site em http://127.0.0.1:5000

## Como rodar manualmente
    python -m venv .venv
    .venv\Scripts\activate
    pip install -r requirements.txt
    python app.py

## Sobre o erro "markupsafe._speedups uses unknown slot ID 86"
Acontece porque o Python 3.15 é uma versão de pré-lançamento e o módulo compilado
do markupsafe não é compatível. Correções aplicadas:
- `app.py` agora detecta o erro e usa a versão em Python puro do markupsafe.
- `iniciar.bat` usa um ambiente virtual limpo (e prefere Python 3.11–3.13, estáveis).

## Outros
- Downloads ficam em `static/downloads/` (Cognify.zip já incluído).
- A área de teste da página inicial usa os arquivos de `static/extensao/` (cópia da extensão, sem alterações) e `static/teste/` (apoio para rodar a extensão dentro da página). Ao atualizar a extensão, troque os dois: a pasta `static/extensao/` e o .zip.
- Mensagens recebidas: /admin/reclamacoes?chave=admin (defina ADMIN_KEY e SECRET_KEY antes de publicar).
