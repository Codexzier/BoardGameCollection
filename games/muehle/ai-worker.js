/* Mühle – Computergegner im Hintergrund, damit die Oberfläche flüssig bleibt */
importScripts('logic.js');
onmessage = (e) => {
  const { id, state, level } = e.data;
  postMessage({ id, move: self.Muehle.bestMove(state, level) });
};
