import { RANKINGS, fmtPct } from '../utils/analiseRisco.js';

// Políticas dos rankings como seletor: cada cartão mostra o que o ranking permite e tocar escolhe
// o ranking do cliente. Os números vêm do Admin › Análise de risco (politicasDoSite).
const pctCurto = (f) => fmtPct(f).replace(',00', '');

export default function PoliticasRanking({ politicas, valor, onEscolher, rotulo }) {
  return (
    <div className="pol">
      <div className="pol__topo">
        <span id="pol-rotulo" className="pol__rotulo">{rotulo}</span>
        <small>Pró-soluto · prazo · comprometimento total / construtora</small>
      </div>
      <div className="pol__grade" role="radiogroup" aria-labelledby="pol-rotulo">
        {RANKINGS.map((k) => {
          const p = politicas[k];
          const ativo = valor === k;
          const nao = k === 'nao_elegivel';
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={ativo}
              className={`pol__card pol__card--${k}${ativo ? ' pol__card--ativo' : ''}`}
              onClick={() => onEscolher(ativo ? '' : k)}
            >
              <span className="pol__cab">
                <span className="pol__medalha" aria-hidden="true">{nao ? '×' : p.rotulo[0]}</span>
                <b>{p.rotulo}</b>
                {ativo && <em>cliente</em>}
              </span>
              {nao ? (
                <span className="pol__nao">Sem pró-soluto parcelado<small>Fale com o viabilizador</small></span>
              ) : (
                <>
                  <span className="pol__ps"><strong>{pctCurto(p.proSoluto)}</strong> pró-soluto</span>
                  <span className="pol__linha">
                    <span>até {p.prazoMax}x</span>
                    <span>{p.comprometimentoTotal != null ? pctCurto(p.comprometimentoTotal) : '—'} / {pctCurto(p.comprometimentoConstrutora)} da renda</span>
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
