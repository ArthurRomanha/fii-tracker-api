# FII Track API

API para receber cotações diárias, guardar no Vercel Blob privado e servir até os cinco pregões mais recentes.

## Antes de publicar

1. No projeto da Vercel, crie e conecte um **Private Blob Store**.
2. Em **Settings → Environment Variables**, configure `API_TOKEN` com um segredo longo. Use o mesmo valor na propriedade `API_TOKEN` do Apps Script.
3. Confira se a integração do Blob está conectada ao projeto e disponibilizou as credenciais necessárias para `@vercel/blob`.
4. Crie uma chave gratuita na [Cotações Hoje API](https://api.cotacoeshoje.com/api-docs) e configure `COTACOES_HOJE_API_KEY` nas variáveis de ambiente da Vercel. A chave fica somente no servidor.

## Publicar

Requer Node.js 20 ou superior e Vercel CLI instalado e autenticado.

```powershell
npm install -g vercel
vercel login
npm install
vercel link
vercel env pull .env.local
npm run dev
```

Depois de vincular esta pasta a um projeto Vercel, publique com:

```powershell
npm run deploy
```

## Rotas

- `GET /api/health` — verifica se a API está ativa.
- `GET /api/cotacoes` — retorna o histórico em ordem de data e atualiza `PrecoAtual` no último dia com cotações externas quando `COTACOES_HOJE_API_KEY` estiver configurada.
- `GET /api/cotacoes?date=2026-12-08` — retorna um dia específico.
- `POST /api/cotacoes` — recebe JSON diário com `Ticker`, `Minima` e `Maxima`; `PrecoAtual` é opcional. Exige `Authorization: Bearer <API_TOKEN>`.

Configure `API_TOKEN` nas variáveis de ambiente do projeto Vercel antes de publicar. Não coloque o token no código nem envie o arquivo `.env.local` ao Git.

Corpo esperado:

```json
{
  "2026-12-08": [
    {
      "Ticker": "HGRU11",
      "Minima": 112.9,
      "Maxima": 114.26
    }
  ]
}
```

Cada data é salva como um objeto privado separado no Blob. Um novo POST da mesma data substitui aquele dia. Após salvar, a API apaga as datas mais antigas e mantém no máximo cinco.

As cotações atuais vêm do endpoint gratuito `/v1/quote/{ticker}` da Cotações Hoje. A API consulta cada ticker uma vez e guarda os resultados em um Blob privado por 20 minutos; acessos ao app durante esse período reutilizam o cache. O provedor informa que as cotações podem ter atraso de até 15 minutos. Se o provedor falhar para um ticker, a API conserva o último preço conhecido.

O Apps Script pode enviar apenas `Ticker`, `Minima` e `Maxima`. O GET continua incluindo `PrecoAtual`, usando a cotação externa ou o último preço conhecido como fallback.

Depois de adicionar ou alterar uma variável de ambiente, faça um novo deploy na Vercel para ela entrar em vigor.

No Apps Script, configure `URL_API` como `https://SEU-PROJETO.vercel.app/api/cotacoes`. O Apps Script roda nos servidores do Google; por isso, precisa usar a URL pública do deploy, não `localhost`.
