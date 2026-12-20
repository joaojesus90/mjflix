# MJflix

A nossa lista de séries partilhada: o que estamos a ver, quando saem os episódios e o que ver a seguir.

- `?demo` no fim do endereço abre a app com dados ilustrativos.
- Sem `config.js` preenchido, a lista fica só no telemóvel (modo local).

## Ligar tudo

1. **GitHub Pages**: Settings, Pages, Deploy from a branch, `main`, `/ (root)`.
2. **TMDB**: criar conta, pedir a chave em Settings, API. Cola-se na app, no primeiro arranque.
3. **OMDb** (opcional): pedir chave gratuita e confirmar o email de ativação.
4. **Firebase**: criar projeto no plano Spark. Depois:
   - Authentication, Sign-in method, ativar Google.
   - Authentication, Settings, Authorized domains, juntar `<utilizador>.github.io`.
   - Firestore Database, criar em modo de produção, região europeia.
   - Firestore, Rules, colar `firestore.rules` com os dois emails e publicar.
   - Project settings, Your apps, Web, copiar `firebaseConfig` para `config.js`.

As chaves do TMDB e do OMDb nunca vão para este repositório: ficam no Firestore, atrás do login.

## Créditos

Este produto usa a API do TMDB, mas não é aprovado nem certificado pelo TMDB. Disponibilidade: JustWatch. Dias e horas: TVmaze (CC BY-SA). Notas: OMDb. Ícones: Lucide (ISC). Tipo de letra: Schibsted Grotesk, Limelight e Fredoka (OFL).

## Publicar

Antes de cada envio, correr `python3 tools/stamp.py`: marca a versão e obriga os browsers a buscar os ficheiros novos.
