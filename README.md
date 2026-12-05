# Hosp — bot do WhatsApp

O Hosp fica no grupo e responde toda vez que alguém falar o nome dele.

Exemplo no grupo:
> hosp que dia é hoje?
> **Hoje é sexta-feira, 4 de dezembro de 2026.**

## O que você precisa

1. **Um número só para o Hosp** — o chip/número extra que você já tem. Não use o seu número pessoal aqui.
2. **Um computador ligado** para o bot rodar, ou um servidor (ex: Render, Railway). Se o computador desligar, o Hosp fica offline.
3. **Node.js instalado** no computador (baixe em nodejs.org — versão 18 ou maior).
4. **Uma chave da IA (opcional, mas recomendada)** — para ele responder sobre tudo, igual ChatGPT. Sem ela, ele só responde data, hora e coisas simples.
   - Crie em: https://platform.openai.com/api-keys
   - É a OpenAI que cobra pelo uso, não é grátis ilimitado. O modelo padrão é o `gpt-4o-mini`, o mais barato.

## Como ligar o Hosp — passo a passo

### 1. Instalar
No computador, abra o terminal na pasta `hosp-bot` e rode:
```
npm install
```

### 2. Configurar a chave da IA
```
cp .env.example .env
```
Abra o arquivo `.env` e cole sua chave em `OPENAI_API_KEY=`.

Sem chave, o bot liga do mesmo jeito, mas só responde data/hora.

### 3. Conectar o número do Hosp
```
npm start
```
Vai aparecer um QR Code no terminal. No celular do número do Hosp:
**WhatsApp > Aparelhos conectados > Conectar um aparelho** e escaneie o QR.

Depois da primeira vez, ele já fica salvo na pasta `auth` — não precisa escanear de novo, a não ser que desconecte.

### 4. Colocar no grupo
No WhatsApp, adicione o número do Hosp ao grupo, como um contato normal.

### 5. Testar
No grupo, mande:
```
hosp que dia é hoje?
hosp me conta uma piada
hosp o que é buraco negro?
```

## Como ele funciona

- Ele só responde quando a mensagem tem a palavra **hosp** (não importa maiúscula/minúscula).
- Ele não responde as próprias mensagens, nem mensagens de status.
- Se quiser mudar o nome que aciona ele, mude `BOT_NAME` no `.env`.

## Se der problema

- **QR não aparece / expirou:** feche com Ctrl+C, apague a pasta `auth` e rode `npm start` de novo.
- **Ele não responde no grupo:** confira se o número do Hosp está no grupo, se o computador está ligado e com o `npm start` rodando, e se a mensagem tem a palavra "hosp".
- **"Não consegui responder agora":** confira a chave no `.env` e se há crédito na conta da OpenAI.
- **WhatsApp desconectou:** abra de novo o `npm start` e escaneie o QR novamente.

## Aviso

Este bot usa uma biblioteca não oficial do WhatsApp (Baileys), do mesmo tipo que muitos bots de grupo usam. O WhatsApp pode, em casos raros, limitar ou banir números que usam automação. Por isso use o número extra do Hosp — não o seu número pessoal.

---

## Subir no Railway (para ficar online 24h, sem PC)

1. Crie uma conta no Railway (railway.app) e um projeto novo.
2. Suba esta pasta para um repositório no GitHub e conecte o Railway a ele, ou use o deploy via CLI do Railway.
3. No Railway, crie um **Volume** e monte em `/app/auth` — assim a sessão do WhatsApp não se perde a cada reinício.
4. Em **Variables**, coloque:
   - `OPENAI_API_KEY` = sua chave da OpenAI
   - `PHONE_NUMBER` = número do Hosp, só números com DDI+DDD (ex: 5575999999999)
   - `BOT_NAME` = hosp
5. Faça o deploy. No log vai aparecer um **código de 8 dígitos**.
6. No celular do número do Hosp: **WhatsApp > Aparelhos conectados > Vincular com número de telefone** e digite o código.
7. Adicione o número do Hosp ao grupo e teste: `hosp que dia é hoje?`

Atenção: o plano de teste do Railway dá $5 de crédito por 30 dias. Depois disso, o plano gratuito tem $1 por mês e o bot pode dormir quando fica sem tráfego — o Hosp, por ficar conectado no WhatsApp, costuma se manter acordado.

---

## Novidades: imagens, memes e humor

O Hosp agora é brincalhão e divertido. Ele responde com humor, conta piada e cria imagem/meme.

No grupo, teste:
```
hosp me conta uma piada
hosp cria uma imagem de um gato astronauta tomando café
hosp meme de segunda-feira
hosp desenha um cachorro surfista
```

- Imagem e meme precisam da chave da OpenAI no `.env` (`OPENAI_API_KEY`), porque gerar imagem cobra por uso.
- Sem a chave, ele continua respondendo texto, data/hora e piadas prontas.

---

## Lembrete / cobrança todo dia 02

O Hosp pode mandar sozinho a cobrança todo mês. Configure nas **Variables** do Railway:

- `REMINDER_JID` = para quem mandar (grupo `@g.us` ou pessoa `@s.whatsapp.net`)
- `REMINDER_DAY` = `2`
- `REMINDER_HOUR` = `9`
- `PIX_KEY` = sua chave Pix
- `PRODUCT_NAME` = nome do produto
- `PRODUCT_VALUE` = valor, ex: `R$ 50,00`

Para testar sem esperar o dia 02, mande no grupo: `hosp teste lembrete`

---

## Conversa no privado

No grupo, ele só responde quando chamam "hosp". No privado, ele responde tudo, sem precisar falar "hosp".

---

## Modo econômico (para gastar pouco)

O Hosp já vem no modo econômico e com tom humano, inteligente e divertido:

- Fala igual o Deivison fala com os amigos: natural, direto, com tá ligado?, tipo, é, e aí, pivete, parceiro, abraça a ideia, confie. Sem forçar oxe, oxente, vixe, meu rei toda hora.
- Responde de verdade, explica direito, conversa e puxa assunto, com humor leve e xingamento leve só na zoeira com os amigos.
- Respostas de texto com limite de 350 tokens por resposta, para conversar melhor sem gastar muito.
- Modelo `gpt-4o-mini`, o mais barato da OpenAI para texto.
- Imagem com `dall-e-2` por padrão: $0,02 por imagem, metade do preço do `dall-e-3` ($0,04).
- Data, hora e piada pronta não gastam nada, porque ele responde sozinho sem chamar a IA.

Para voltar a imagem com mais qualidade, coloque nas Variables do Railway: `IMAGE_MODEL=dall-e-3`
