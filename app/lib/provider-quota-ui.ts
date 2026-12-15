export function coverageMessage(knownUnpriced: number | undefined, unknown: number, language: 'it' | 'en') {
  const it = language === 'it';
  const pieces: string[] = [];
  if (knownUnpriced === undefined) pieces.push(it ? 'Dettaglio prezzi non disponibile.' : 'Pricing detail unavailable.');
  else if (knownUnpriced > 0) pieces.push(it ? `${knownUnpriced} eventi con consumo noto ma senza costo registrato. Verifica le tariffe in Budget; lo storico resta invariato.` : `${knownUnpriced} events with known usage but no recorded cost. Check pricing in Budget; history is unchanged.`);
  if (unknown > 0) pieces.push(it ? `${unknown} eventi con consumo non determinabile: non è possibile stimarne il costo dai dati registrati.` : `${unknown} events with unknown usage: their cost cannot be estimated from recorded data.`);
  pieces.push(it ? 'La stima dei costi è incompleta.' : 'The cost estimate is incomplete.');
  return pieces.join(' ');
}
export function localizePricingError(message: string, language: 'it' | 'en') {
  if (language !== 'it') return message;
  return message.replace(/enter at least one rate\./g, 'inserisci almeno una tariffa.').replace(/Duplicate provider\/model:/g, 'Provider/modello duplicato:').replace(/Row (\d+): invalid provider or model identifier\./g, 'Riga $1: identificativo provider o modello non valido.').replace(/must be between 0 and 100000\./g, 'deve essere compreso tra 0 e 100000.').replace('A maximum of 50 pricing rules is supported.', 'Sono consentite al massimo 50 tariffe.');
}
