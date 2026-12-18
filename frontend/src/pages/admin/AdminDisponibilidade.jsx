import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { useDados } from '../../context/DadosContext.jsx';
import { camposBoraVender, listarEmpreendimentosBV } from '../../services/api.js';
import { mensagemErro, salvarSite } from '../../services/admin.js';
import { normalizar } from '../../utils/format.js';
import { catalogoDoBoraVender, textoEntrega } from '../../utils/disponibilidade.js';

const ORIGEM = { bora: 'Bora Vender', catalogo: 'cadastro do Audaz' };

// Admin → Disponibilidade: quais empreendimentos do Bora Vender aparecem na aba Disponibilidade
// e a previsão de entrega de cada um. Fica na config do site: disponibilidade = { ocultos, entregas }.
export default function AdminDisponibilidade() {
  const { site, empreendimentos: catalogo } = useDados();
  const [lista, setLista] = useState(null);
  const [erroLista, setErroLista] = useState(null);
  const [ocultos, setOcultos] = useState(() => new Set((site.disponibilidade?.ocultos || []).map(String)));
  const [entregas, setEntregas] = useState(() => ({ ...(site.disponibilidade?.entregas || {}) }));
  const [filtro, setFiltro] = useState('');
  const [aviso, setAviso] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [campos, setCampos] = useState(null);

  useEffect(() => {
    listarEmpreendimentosBV().then(setLista).catch(setErroLista);
  }, []);

  // Quando a config do site chega/atualiza, reflete o que está salvo.
  const salvo = JSON.stringify(site.disponibilidade || {});
  useEffect(() => {
    setOcultos(new Set((site.disponibilidade?.ocultos || []).map(String)));
    setEntregas({ ...(site.disponibilidade?.entregas || {}) });
  }, [salvo]); // eslint-disable-line react-hooks/exhaustive-deps

  const visiveisNaLista = useMemo(() => {
    const t = normalizar(filtro.trim());
    return (lista || []).filter((e) => !t || normalizar(`${e.nome} ${e.bairro || ''} ${e.construtora || ''}`).includes(t));
  }, [lista, filtro]);

  const alternar = (id) => setOcultos((o) => {
    const n = new Set(o);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const marcarTodos = (aparecer) => setOcultos((o) => {
    const n = new Set(o);
    visiveisNaLista.forEach((e) => (aparecer ? n.delete(String(e.id)) : n.add(String(e.id))));
    return n;
  });

  async function salvar(e) {
    e.preventDefault();
    setSalvando(true);
    try {
      const limpas = Object.fromEntries(Object.entries(entregas).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => v));
      await salvarSite({ disponibilidade: { ocultos: [...ocultos], entregas: limpas } });
      setAviso({ texto: 'Salvo! A aba Disponibilidade já mostra essa seleção.' });
    } catch (falha) {
      setAviso({ erro: true, texto: mensagemErro(falha) });
    } finally {
      setSalvando(false);
    }
  }

  async function verCampos() {
    setCampos({ carregando: true });
    try {
      const primeiro = lista?.[0]?.id;
      setCampos({ dados: await camposBoraVender(primeiro) });
    } catch (falha) {
      setCampos({ erro: mensagemErro(falha) });
    }
  }

  const total = lista?.length || 0;
  const aparecendo = (lista || []).filter((e) => !ocultos.has(String(e.id))).length;
  const algumDoBora = (lista || []).some((e) => e.entrega);

  return (
    <form className="admin-editor" onSubmit={salvar}>
      <div className="admin__cabecalho">
        <div>
          <h1>Disponibilidade</h1>
          <p>Escolha quais empreendimentos do Bora Vender aparecem na aba “Disponibilidade” e confira a previsão de entrega de cada um.</p>
        </div>
        <Link to="/disponibilidade" target="_blank" className="btn btn--ghost">Ver no site</Link>
      </div>

      <fieldset className="admin-bloco">
        <legend>Empreendimentos {lista && <small className="adisp__conta">{aparecendo} de {total} aparecendo</small>}</legend>
        {erroLista && <p className="admin-erro">Não foi possível carregar a lista do Bora Vender: {mensagemErro(erroLista)}</p>}
        {!lista && !erroLista && <p className="admin-dica">Carregando empreendimentos do Bora Vender…</p>}
        {lista && (
          <>
            <p className="admin-dica admin-dica--bloco">
              Desmarque o que não deve aparecer para os corretores. Lançamentos novos do Bora Vender aparecem automaticamente até você desmarcar.
              A entrega vem do {algumDoBora ? 'Bora Vender' : 'cadastro do empreendimento no Audaz'} quando existir; para corrigir ou completar, digite no campo (ex.: <b>Jun/2027</b>).
            </p>
            <div className="adisp__barra">
              <label className="adisp__busca"><Icon name="search" size={16} /><input type="search" placeholder="Filtrar por nome ou bairro" value={filtro} onChange={(e) => setFiltro(e.target.value)} /></label>
              <button type="button" className="btn btn--ghost" onClick={() => marcarTodos(true)}>Marcar todos</button>
              <button type="button" className="btn btn--ghost" onClick={() => marcarTodos(false)}>Desmarcar todos</button>
            </div>
            <ul className="adisp__lista">
              {visiveisNaLista.map((e) => {
                const id = String(e.id);
                const automatica = e.entrega ? { texto: e.entrega, origem: 'bora' }
                  : catalogoDoBoraVender(e, catalogo)?.entrega ? { texto: catalogoDoBoraVender(e, catalogo).entrega, origem: 'catalogo' } : null;
                return (
                  <li key={id} className={ocultos.has(id) ? 'oculto' : ''}>
                    <label className="interruptor">
                      <input type="checkbox" checked={!ocultos.has(id)} onChange={() => alternar(id)} aria-label={`Mostrar ${e.nome}`} />
                    </label>
                    <span className="adisp__nome">
                      <strong>{e.nome}</strong>
                      <small>{[e.construtora, e.bairro].filter(Boolean).join(' · ')}</small>
                    </span>
                    <label className="adisp__entrega">
                      <span>Entrega</span>
                      <input
                        value={entregas[id] || ''}
                        onChange={(ev) => setEntregas((x) => ({ ...x, [id]: ev.target.value }))}
                        placeholder={automatica ? textoEntrega(automatica.texto) : 'ex.: Jun/2027'}
                      />
                      <small>{entregas[id]?.trim() ? 'digitada aqui' : automatica ? `do ${ORIGEM[automatica.origem]}` : 'sem data'}</small>
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Campos que o Bora Vender envia</legend>
        <p className="admin-dica admin-dica--bloco">
          Para conferir de onde vem a data de entrega: mostra os campos de um empreendimento e de uma unidade como chegam do Bora Vender.
        </p>
        <button type="button" className="btn btn--ghost" onClick={verCampos} disabled={!lista?.length || campos?.carregando}>
          {campos?.carregando ? 'Consultando…' : 'Ver campos'}
        </button>
        {campos?.erro && <p className="admin-erro">{campos.erro}</p>}
        {campos?.dados && (
          <div className="adisp__campos">
            {[['Empreendimento', campos.dados.empreendimento], ['Unidade', campos.dados.unidade]].map(([titulo, obj]) => (
              <div key={titulo}>
                <h4>{titulo}</h4>
                <dl>{Object.entries(obj || {}).map(([k, v]) => <div key={k} className={/entrega|habite|obra|previs/i.test(k) ? 'destaque' : ''}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              </div>
            ))}
          </div>
        )}
      </fieldset>

      <div className="admin-rodape">
        {aviso && <p className={aviso.erro ? 'admin-erro' : 'admin-ok'}>{aviso.texto}</p>}
        <button type="submit" className="btn btn--primary" disabled={salvando || !lista}>{salvando ? 'Salvando…' : 'Salvar e publicar'}</button>
      </div>
    </form>
  );
}
