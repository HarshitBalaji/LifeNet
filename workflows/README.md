# n8n workflow setup

Choose **one** dispatcher. Both variants expose POST /webhook/lifenet/advance. Both run the same simulation code and use one Qwen model for all agents. The files are inactive on import. The live dashboard and clock come from the full LifeNet package.

## Portable option

Import and publish only **portable/00-Dispatcher.json**. Each of the three Execute Sub-workflow nodes contains a JSON child workflow. It sends a constrained /api/chat request directly to Ollama. The response schema allows a valid choice and short explanation. The workflow supplies identity and time. No credential selection is needed for an unauthenticated local Ollama server.

The packaged URL is http://172.17.0.1:11434/api/chat. If necessary, regenerate both variants from the project root using Node.js and import the updated portable dispatcher.

```bash
OLLAMA_BASE=http://172.17.0.1:11434 OLLAMA_MODEL=qwen3:4b-instruct node build.mjs
```

The URL must work **from the n8n container**. The following check assumes your container is named n8n.

```bash
docker exec n8n node -e "fetch('http://172.17.0.1:11434/api/tags').then(r=>r.json()).then(x=>console.log(x.models.map(m=>m.name)))"
```

## Linked AI Agent option

Choose this option to present and edit native n8n AI Agent nodes on separate canvases. Use your existing **Ollama account** credential. No credentials are in the files.

1. If the portable dispatcher is published, unpublish that dispatcher before publishing the replacement.
2. Import native/01-Hospital.json, native/02-Blood-Bank.json and native/03-Delivery-Bot.json as three separate workflows in the same project.
3. Open each **Ollama Chat Model** node, select your credential and check the model is qwen3:4b-instruct. Save and **publish each child first**. Each child has an optional Calculator tool. Identity and numerical allocation are validated in code.
4. Import native/00-Dispatcher.json. Open the Hospital Agent, Blood Bank Agent and Delivery Bot Agent nodes. Pick the matching imported workflow from the list in each node. The UI can assign new workflow IDs. Keep Wait for Sub-Workflow Completion enabled.
5. Save and publish the dispatcher. Use the production webhook, then start the live service with `bash start.sh n8n`. The app's n8n badge indicates the selected engine. Verify the connection by stepping a V2 run and checking the first Policy event, or run `node tests/check-n8n.mjs`.

## Inspect or troubleshoot

- The dispatcher accepts a checkpoint and a bounded advance command from the server. Running the webhook workflow with an empty manual input will not supply a world. Use the dashboard or the check script.
- Publish errors about children require publishing the three role workflows first and checking their links. A 404 usually indicates an unpublished dispatcher, the wrong webhook path or the test URL.
- Run the container check above if the chat model works on localhost but fails in n8n. Check that the actual listener used by the container lists the instruct model.
- The native version accepts a JSON object with choice and reason. If a local model adds prose or invalid keys, the clock pauses and the state stays at the last committed checkpoint. Check failed executions and resume after correction. The portable variant constrains generation at the Ollama API.
- To inspect individual successful calls during a short demonstration, enable saving successful production executions in the workflows' settings. The exports disable this option to limit growth during long runs. Full simulation events live in the app database.
- Do not expose the dispatcher to the public internet. It expects a trusted local caller. The webhook runs a computation with the supplied world and does not have database credentials.
