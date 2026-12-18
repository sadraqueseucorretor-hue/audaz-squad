import Icon from './Icon.jsx';
import { fmtPct } from '../utils/analiseRisco.js';

// Quadro de risco da coluna de resultado: situação geral e os indicadores, verde (dentro) ou
// vermelho (fora). Só lê o resultado de analisarRisco; os detalhes ficam na análise completa.
const GERAL = {
  dentro: 'Dentro da política',
  fora: 'Fora da política',
  incompleta: 'Faltam dados',
};
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const curto = { proSoluto: 'Pró-soluto', total: 'Comprometimento total', construtora: 'Construtora' };

export default function RiscoResumo({ a, rotuloRanking, comEscalonado, sugestao, rotuloAto, onUsarSinal, onDetalhes }) {
  const alertas = a.alertas.filter((x) => x.nivel === 'alto').slice(0, 3);
  const faltam = a.alertas.filter((x) => x.nivel === 'info');
  return (
    <div id="sim-risco" className={`sim__card rres rres--${a.resumo}`}>
      <header className="rres__topo">
        <h3>Risco{rotuloRanking ? ` · ${rotuloRanking}` : ''}</h3>
        <span className="rres__geral">{GERAL[a.resumo] || GERAL.incompleta}</span>
      </header>
      {a.completo ? (
        <ul className="rres__lista">
          {a.indicadores.map((i) => (
            <li key={i.chave} className={`rres__item rres__item--${i.situacao}`}>
              <span>{curto[i.chave] || i.rotulo}</span>
              <b>{i.valor != null ? fmtPct(i.valor) : '—'}</b>
              <small>/ {i.limite != null ? fmtPct(i.limite) : '—'}</small>
            </li>
          ))}
          {comEscalonado && (
            <li className={`rres__item rres__item--${a.planos.escalonado}`}>
              <span>Escalonado (por faixa)</span>
              <b>{a.planos.escalonado === 'fora' ? 'Fora' : 'Dentro'}</b>
              <small />
            </li>
          )}
        </ul>
      ) : (
        <ul className="rres__faltam">{faltam.map((x) => <li key={x.texto}>{x.texto}</li>)}</ul>
      )}
      {alertas.length > 0 && <ul className="rres__alertas">{alertas.map((x) => <li key={x.texto}>{x.texto}</li>)}</ul>}
      {sugestao && (sugestao.motivo ? (
        <p className="rres__sinal rres__sinal--nao">{sugestao.motivo}</p>
      ) : (
        <div className="rres__sinal">
          <span>Para entrar na política</span>
          <strong>+ {brl(sugestao.adicional)} de sinal</strong>
          <small>{rotuloAto} passaria para {brl(sugestao.atoNovo)} · parcela {brl(sugestao.parcela)}</small>
          <button type="button" className="btn btn--ghost" onClick={() => onUsarSinal(sugestao.atoNovo)}>Usar este sinal</button>
        </div>
      ))}
      <button type="button" className="sim__link rres__mais" onClick={onDetalhes}><Icon name="list" size={14} /> Detalhes e memória do risco</button>
    </div>
  );
}
