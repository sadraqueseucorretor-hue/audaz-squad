import { RANKINGS, fmtPct } from '../utils/analiseRisco.js';

// Ranking do cliente: uma linha de botões compactos (medalha, nome, pró-soluto). Os detalhes da
// política aparecem numa linha só, do ranking escolhido. Números do Admin › Análise de risco.
const pctCurto = (f) => fmtPct(f).replace(',00', '');

export default function PoliticasRanking({ politicas, valor, onEscolher, rotulo }) {
  const p = valor ? politicas[valor] : null;
  return (
    <div className="pol">
      <span id="pol-rotulo" className="pol__rotulo">{rotulo}</span>
      <div className="pol__grade" role="radiogroup" aria-labelledby="pol-rotulo">
        {RANKINGS.map((k) => {
          const nao = k === 'nao_elegivel';
          const ativo = valor === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={ativo}
              className={`pol__chip pol__chip--${k}${ativo ? ' pol__chip--ativo' : ''}`}
              onClick={() => onEscolher(ativo ? '' : k)}
            >
              <span className="pol__medalha" aria-hidden="true">{nao ? '×' : politicas[k].rotulo[0]}</span>
              <span className="pol__nome">{politicas[k].rotulo}</span>
              {!nao && <b>{pctCurto(politicas[k].proSoluto)}</b>}
            </button>
          );
        })}
      </div>
      {p && (
        <p className={`pol__detalhe${valor === 'nao_elegivel' ? ' pol__detalhe--nao' : ''}`}>
          {valor === 'nao_elegivel'
            ? 'Sem pró-soluto parcelado · fale com o viabilizador'
            : `Pró-soluto até ${pctCurto(p.proSoluto)} · até ${p.prazoMax}x · comprometimento total ${p.comprometimentoTotal != null ? pctCurto(p.comprometimentoTotal) : '—'} · construtora ${pctCurto(p.comprometimentoConstrutora)} da renda`}
        </p>
      )}
    </div>
  );
}
