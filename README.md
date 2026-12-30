# Indicador Metran

Painel particular de mercado da pecuária em Goiás: https://arthurnmt.github.io/indicadormetran/

- `robo/coleta.py` lê as fontes três vezes por dia, de segunda a sexta, pelo GitHub Actions.
- As leituras ficam cifradas em `dados/`. O robô só tem a chave pública; a chave de leitura está protegida pelo PIN.
- O registro das execuções mostra quais fontes responderam, sem os preços.
- Os dados pertencem às fontes citadas no site e servem para consulta particular.
