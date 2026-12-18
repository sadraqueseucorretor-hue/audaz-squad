import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { obterDisponibilidade } from '../services/api.js';
import {
  agruparEspelho, ehEscolhivel, numeroCurto, termosDeBusca, textoEntrega, unidadeCombina,
} from '../utils/disponibilidade.js';

const brl = (n) => (typeof n === 'number' ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—');
const porTexto = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true });

// Janela do Simulador Audaz para escolher a unidade a partir da disponibilidade do Bora Vender.
// Lista: só Disponível e Mirror. Espelho: todas as unidades, mas só Disponível/Mirror podem ser escolhidas.
export default function EscolherUnidade({ emp, entregaEmp, onEscolher, onFechar }) {
  const [disp, setDisp] = useState(null);
  const [erro, setErro] = useState(null);
  const [visao, setVisao] = useState('lista');
  const [busca, setBusca] = useState('');
  const [sobre, setSobre] = useState(null); // { u, rect } da unidade sob o mouse (cartão de informações)
  const mostrarInfo = (u) => (e) => setSobre({ u, rect: e.currentTarget.getBoundingClientRect() });
  const esconderInfo = () => setSobre(null);

  useEffect(() => {
    let atual = true;
    obterDisponibilidade(emp.id)
      .then((d) => atual && setDisp(d))
      .catch((e) => atual && setErro(e));
    return () => { atual = false; };
  }, [emp.id]);

  useEffect(() => {
    const fechar = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', fechar);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', fechar);
      document.body.style.overflow = '';
    };
  }, [onFechar]);

  const termos = useMemo(() => termosDeBusca(busca), [busca]);
  const todas = disp?.unidades || [];
  const escolhiveis = useMemo(
    () => todas.filter(ehEscolhivel).sort((a, b) => porTexto(a.bloco, b.bloco) || porTexto(a.identificador, b.identificador)),
    [todas],
  );
  const naLista = escolhiveis.filter((u) => unidadeCombina(u, termos));
  const grupos = useMemo(() => agruparEspelho(todas), [todas]);

  return (
    <div className="escolher" role="dialog" aria-modal="true" aria-label={`Unidades de ${emp.nome}`} onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="escolher__janela">
        <header className="escolher__topo">
          <div>
            <strong>{emp.nome}</strong>
            <span>
              {disp ? `${escolhiveis.length} ${escolhiveis.length === 1 ? 'unidade disponível' : 'unidades disponíveis'} (Disponível e Mirror)` : 'Carregando disponibilidade…'}
              {entregaEmp && ` · Entrega ${textoEntrega(entregaEmp)}`}
            </span>
          </div>
          <button type="button" className="escolher__fechar" onClick={onFechar} aria-label="Fechar"><Icon name="close" size={18} /></button>
        </header>

        <div className="escolher__barra">
          <label className="escolher__busca">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Buscar unidade, bloco ou planta (ex.: bl03 401)" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus={window.innerWidth > 640} />
          </label>
          <div className="disp__visao" role="group" aria-label="Visualização">
            <button type="button" aria-pressed={visao === 'lista'} onClick={() => setVisao('lista')}><Icon name="list" size={16} /> Lista</button>
            <button type="button" aria-pressed={visao === 'espelho'} onClick={() => setVisao('espelho')}><Icon name="grid" size={16} /> Espelho</button>
          </div>
        </div>

        <div className="escolher__conteudo" onScroll={esconderInfo}>
          {erro && <p className="escolher__aviso">Não foi possível carregar a disponibilidade: {erro.message || 'erro no Bora Vender'}. Preencha a unidade e o valor à mão.</p>}
          {!disp && !erro && <p className="escolher__aviso">Carregando disponibilidade…</p>}
          {disp && visao === 'lista' && (
            naLista.length === 0 ? (
              <p className="escolher__aviso">{escolhiveis.length ? 'Nenhuma unidade com essa busca.' : 'Nenhuma unidade Disponível ou Mirror neste empreendimento.'}</p>
            ) : (
              <div className="escolher__tabela">
                <table>
                  <thead>
                    <tr><th>Unidade</th><th>Bloco</th><th>Andar</th><th>Planta</th><th>Área</th><th>Status</th><th>Entrega</th><th>Valor final</th><th /></tr>
                  </thead>
                  <tbody>
                    {naLista.map((u) => (
                      <tr key={u.id} onClick={() => onEscolher(u)}>
                        <td><b>{u.identificador}</b></td>
                        <td>{u.bloco || '—'}</td>
                        <td>{u.andar ?? '—'}</td>
                        <td>{u.tipo_planta || '—'}</td>
                        <td>{u.area_privativa != null ? `${u.area_privativa} m²` : '—'}</td>
                        <td><span className={`escolher__selo ${u.categoria_status === 'disponivel' ? 'disp' : 'mirror'}`}>{u.status}</span></td>
                        <td>{u.entrega ? textoEntrega(u.entrega) : '—'}</td>
                        <td className="num">{brl(u.valor_final_kit)}</td>
                        <td><button type="button" className="btn btn--primary escolher__btn">Escolher</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
          {disp && visao === 'espelho' && (
            <>
              <p className="escolher__legenda">
                <span><i className="unid unid--disponivel" /> Disponível</span>
                <span><i className="unid unid--mirror" /> Mirror</span>
                <span>As demais aparecem apagadas e não podem ser escolhidas.</span>
              </p>
              <div className="espelho">
                {grupos.map((g) => (
                  <section key={g.bloco} className="espelho__bloco">
                    <header className="espelho__topo">
                      <h3>{g.bloco}</h3>
                      <span>{g.andares.reduce((n, a) => n + a.unidades.filter(ehEscolhivel).length, 0)} para escolher</span>
                    </header>
                    {g.andares.map((a) => (
                      <div key={a.andar} className="espelho__andar">
                        <span className="espelho__num-andar">{typeof a.andar === 'number' ? `${a.andar}º` : a.andar}</span>
                        <div className="espelho__unidades">
                          {a.unidades.map((u) => {
                            const pode = ehEscolhivel(u);
                            const mirror = pode && u.categoria_status !== 'disponivel';
                            const combina = unidadeCombina(u, termos);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                aria-disabled={!pode}
                                className={`unid unid--${mirror ? 'mirror' : u.categoria_status}${!pode || !combina ? ' unid--fora' : ''}`}
                                aria-label={`${u.identificador} · ${u.status}`}
                                onMouseEnter={mostrarInfo(u)}
                                onMouseLeave={esconderInfo}
                                onFocus={mostrarInfo(u)}
                                onBlur={esconderInfo}
                                onClick={() => pode && onEscolher(u)}
                              >
                                {numeroCurto(u.identificador)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {sobre && visao === 'espelho' && <CartaoUnidade u={sobre.u} rect={sobre.rect} />}
    </div>
  );
}

// Cartão com os dados da unidade, ao lado do quadradinho do espelho (vira para o outro lado perto da borda).
function CartaoUnidade({ u, rect }) {
  const largura = 260;
  const pode = ehEscolhivel(u);
  const linhas = [
    ['Bloco / andar', [u.bloco, u.andar != null ? `${u.andar}º andar` : null].filter(Boolean).join(' · ')],
    ['Planta', u.tipo_planta],
    ['Área', u.area_privativa != null ? `${u.area_privativa} m²` : null],
    ['Quartos', u.num_quartos != null ? `${u.num_quartos}${u.num_suites ? ` (${u.num_suites} suíte${u.num_suites > 1 ? 's' : ''})` : ''}` : null],
    ['Vagas', u.vagas || null],
    ['Entrega', u.entrega ? textoEntrega(u.entrega) : null],
    ['Avaliação do banco', u.valor_aval_bancaria != null ? brl(u.valor_aval_bancaria) : null],
  ].filter(([, v]) => v != null && v !== '');
  const direita = rect.right + 10 + largura < window.innerWidth;
  const left = direita ? rect.right + 10 : Math.max(8, rect.left - 10 - largura);
  const top = Math.max(8, Math.min(rect.top - 8, window.innerHeight - 300));
  return (
    <div className="cartao-unid" style={{ left, top, width: largura }} role="tooltip">
      <header>
        <strong>{u.identificador}</strong>
        <span className={`escolher__selo ${u.categoria_status === 'disponivel' ? 'disp' : pode ? 'mirror' : 'outro'}`}>{u.status}</span>
      </header>
      <p className="cartao-unid__valor">{brl(u.valor_final_kit)}<small>valor final</small></p>
      <dl>{linhas.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="cartao-unid__dica">{pode ? 'Clique para escolher esta unidade' : 'Indisponível para simulação'}</p>
    </div>
  );
}
