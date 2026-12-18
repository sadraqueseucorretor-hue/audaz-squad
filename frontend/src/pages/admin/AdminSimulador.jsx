import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { useDados } from '../../context/DadosContext.jsx';
import { auditoriaConfig } from '../../services/api.js';
import { mensagemErro, salvarSite } from '../../services/admin.js';
import {
  CAMPOS_OBRIGATORIOS, CONFIG_PADRAO, MODOS_DESCONTO, SECOES, TIPOS_RECURSO, configDoSimulador,
} from '../../utils/regrasProposta.js';

// Admin → Simulador: nomes dos descontos e recursos, sinais, anuais, fluxo linear, prazos, campos e
// ordem das seções. Fica na config do site (chave `simulador`), gravada no banco; cada alteração
// fica registrada na auditoria do servidor (usuário, data e o que mudou).
// O papel de cada item na conta vem da lista (desconto × recurso) e do TIPO do recurso — que não se
// edita depois de criado —, então renomear nunca muda uma fórmula.

const idNovo = (nome, existentes) => {
  const base = (nome || 'item').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item';
  let id = base;
  for (let n = 2; existentes.includes(id); n++) id = `${base}_${n}`;
  return id;
};
const mover = (lista, i, d) => {
  const j = i + d;
  if (j < 0 || j >= lista.length) return lista;
  const copia = [...lista];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
};
const numOuNulo = (t) => {
  const n = Number(String(t ?? '').replace(',', '.'));
  return String(t ?? '').trim() && Number.isFinite(n) && n >= 0 ? n : null;
};
const listaNumeros = (t) => [...new Set(String(t).split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
const NOMES_CONFIG = { simulador: 'Simulador', analiseRisco: 'Análise de risco', disponibilidade: 'Disponibilidade', marca: 'Marca', logo: 'Logo' };
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');

export default function AdminSimulador() {
  const { site } = useDados();
  const [cfg, setCfg] = useState(() => configDoSimulador(site));
  const [textoPrazos, setTextoPrazos] = useState(() => configDoSimulador(site).prazos.join(', '));
  const [textoFaixas, setTextoFaixas] = useState(() => configDoSimulador(site).faixas.join(', '));
  const [aviso, setAviso] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [historico, setHistorico] = useState(null);

  const salvo = JSON.stringify(site.simulador || {});
  useEffect(() => {
    const c = configDoSimulador(site);
    setCfg(c);
    setTextoPrazos(c.prazos.join(', '));
    setTextoFaixas(c.faixas.join(', '));
  }, [salvo]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregarHistorico = () => auditoriaConfig(100).then(setHistorico).catch((e) => setHistorico({ erro: mensagemErro(e) }));
  useEffect(() => { carregarHistorico(); }, []);

  const set = (campo, valor) => setCfg((c) => ({ ...c, [campo]: valor }));
  const setItem = (lista, i, campo, valor) => setCfg((c) => ({ ...c, [lista]: c[lista].map((x, k) => (k === i ? { ...x, [campo]: valor } : x)) }));
  const remover = (lista, i) => setCfg((c) => ({ ...c, [lista]: c[lista].filter((_, k) => k !== i) }));
  const subir = (lista, i, d) => setCfg((c) => ({ ...c, [lista]: mover(c[lista], i, d) }));

  async function salvar(e) {
    e.preventDefault();
    const prazos = listaNumeros(textoPrazos);
    const faixas = listaNumeros(textoFaixas);
    const nomesVazios = [...cfg.descontos, ...cfg.recursos].some((x) => !String(x.nome || '').trim());
    if (nomesVazios) return setAviso({ erro: true, texto: 'Todo desconto e recurso precisa de um nome.' });
    if (!prazos.length) return setAviso({ erro: true, texto: 'Informe ao menos um prazo.' });
    if (!faixas.length) return setAviso({ erro: true, texto: 'Informe ao menos uma quantidade de faixas.' });
    if (cfg.camposAdicionais.some((c) => !String(c.rotulo || '').trim())) return setAviso({ erro: true, texto: 'Todo campo adicional precisa de um nome.' });
    const limiteRenda = Number(cfg.anuais.limiteRenda);
    if (!(limiteRenda > 0 && limiteRenda <= 1)) return setAviso({ erro: true, texto: 'O limite dos anuais deve ficar entre 1% e 100% da renda.' });
    const pre = Number(cfg.correcao.pre);
    const pos = Number(cfg.correcao.pos);
    if (![pre, pos].every((v) => Number.isFinite(v) && v >= 0 && v < 20) || String(cfg.correcao.pre).trim() === '' || String(cfg.correcao.pos).trim() === '') {
      return setAviso({ erro: true, texto: 'As taxas de correção devem ser números entre 0 e 20 (% ao mês).' });
    }
    const final = {
      ...cfg,
      correcao: { pre, pos },
      recursos: cfg.recursos.map(({ novo, ...r }) => r), // eslint-disable-line no-unused-vars
      prazos,
      faixas,
      prazoPadrao: prazos.includes(Number(cfg.prazoPadrao)) ? Number(cfg.prazoPadrao) : prazos[prazos.length - 1],
      faixasPadrao: faixas.includes(Number(cfg.faixasPadrao)) ? Number(cfg.faixasPadrao) : faixas[0],
      sinais: { ...cfg.sinais, maximo: Math.max(cfg.sinais.rotulos.length, Number(cfg.sinais.maximo) || 0) },
    };
    setSalvando(true);
    try {
      await salvarSite({ simulador: final });
      setAviso({ texto: 'Salvo! O Simulador Audaz já usa esta configuração.' });
      carregarHistorico();
    } catch (falha) {
      setAviso({ erro: true, texto: mensagemErro(falha) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form className="admin-editor" onSubmit={salvar}>
      <div className="admin__cabecalho">
        <div>
          <h1>Simulador</h1>
          <p>Personalize o Simulador Audaz. As contas (correção, linear, escalonado) não mudam por aqui: renomear um item muda só o texto.</p>
        </div>
        <Link to="/simulador/audaz" target="_blank" className="btn btn--ghost">Abrir simulador</Link>
      </div>

      <fieldset className="admin-bloco">
        <legend>Descontos comerciais</legend>
        <p className="admin-dica admin-dica--bloco">Abatem do valor original e formam o valor final da unidade. Excluir ou desativar não apaga valores de simulações já salvas: elas continuam mostrando o item.</p>
        <div className="asim__tabela">
          <table>
            <thead><tr><th>Ordem</th><th>Nome</th><th>Aceita</th><th>Limite R$</th><th>Limite %</th><th>Obrigatório</th><th>Ativo</th><th /></tr></thead>
            <tbody>
              {cfg.descontos.map((d, i) => (
                <tr key={d.id} className={d.ativo === false ? 'off' : ''}>
                  <td><Ordem onSubir={() => subir('descontos', i, -1)} onDescer={() => subir('descontos', i, 1)} /></td>
                  <td><input value={d.nome} onChange={(e) => setItem('descontos', i, 'nome', e.target.value)} aria-label="Nome do desconto" /></td>
                  <td>
                    <select value={d.modo} onChange={(e) => setItem('descontos', i, 'modo', e.target.value)} aria-label={`Tipo do ${d.nome}`}>
                      {Object.entries(MODOS_DESCONTO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
                    </select>
                  </td>
                  <td><input className="asim__num" inputMode="decimal" value={d.limiteValor ?? ''} placeholder="—" onChange={(e) => setItem('descontos', i, 'limiteValor', numOuNulo(e.target.value))} aria-label={`Limite em R$ do ${d.nome}`} /></td>
                  <td><input className="asim__num" inputMode="decimal" value={d.limitePercentual ?? ''} placeholder="—" onChange={(e) => setItem('descontos', i, 'limitePercentual', numOuNulo(e.target.value))} aria-label={`Limite em % do ${d.nome}`} /></td>
                  <td><input type="checkbox" checked={Boolean(d.obrigatorio)} onChange={(e) => setItem('descontos', i, 'obrigatorio', e.target.checked)} aria-label={`${d.nome} obrigatório`} /></td>
                  <td><input type="checkbox" checked={d.ativo !== false} onChange={(e) => setItem('descontos', i, 'ativo', e.target.checked)} aria-label={`${d.nome} ativo`} /></td>
                  <td><button type="button" className="asim__excluir" onClick={() => remover('descontos', i)} aria-label={`Excluir ${d.nome}`}><Icon name="close" size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn--ghost" onClick={() => set('descontos', [...cfg.descontos, {
          id: idNovo('desconto', cfg.descontos.map((x) => x.id)), nome: 'Novo desconto', modo: 'valor', ativo: true, obrigatorio: false, limiteValor: null, limitePercentual: null,
        }])}>+ Novo desconto</button>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Composição financeira (recursos)</legend>
        <p className="admin-dica admin-dica--bloco">Recursos de pagamento que reduzem a entrada. O <b>tipo</b> define o papel na conta e na análise de risco (o de financiamento entra no comprometimento) e não muda depois de criado.</p>
        <div className="asim__tabela">
          <table>
            <thead><tr><th>Ordem</th><th>Nome</th><th>Tipo</th><th>Obrigatório</th><th>Ativo</th><th /></tr></thead>
            <tbody>
              {cfg.recursos.map((r, i) => (
                <tr key={r.id} className={r.ativo === false ? 'off' : ''}>
                  <td><Ordem onSubir={() => subir('recursos', i, -1)} onDescer={() => subir('recursos', i, 1)} /></td>
                  <td><input value={r.nome} onChange={(e) => setItem('recursos', i, 'nome', e.target.value)} aria-label="Nome do recurso" /></td>
                  <td>
                    {r.novo ? (
                      <select value={r.tipo} onChange={(e) => setItem('recursos', i, 'tipo', e.target.value)} aria-label="Tipo do recurso">
                        {Object.entries(TIPOS_RECURSO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                      </select>
                    ) : <span className="asim__tipo">{TIPOS_RECURSO[r.tipo] || r.tipo}</span>}
                  </td>
                  <td><input type="checkbox" checked={Boolean(r.obrigatorio)} onChange={(e) => setItem('recursos', i, 'obrigatorio', e.target.checked)} aria-label={`${r.nome} obrigatório`} /></td>
                  <td><input type="checkbox" checked={r.ativo !== false} onChange={(e) => setItem('recursos', i, 'ativo', e.target.checked)} aria-label={`${r.nome} ativo`} /></td>
                  <td><button type="button" className="asim__excluir" onClick={() => remover('recursos', i)} aria-label={`Excluir ${r.nome}`}><Icon name="close" size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn--ghost" onClick={() => set('recursos', [...cfg.recursos, {
          id: idNovo('recurso', cfg.recursos.map((x) => x.id)), nome: 'Novo recurso', tipo: 'outro', ativo: true, obrigatorio: false, novo: true,
        }])}>+ Novo recurso</button>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Ato e sinais</legend>
        <div className="asim__grade">
          {cfg.sinais.rotulos.map((r, i) => (
            <label key={i} className="campo">
              <span>{i === 0 ? 'Nome do sinal no ato (obrigatório)' : `Nome do sinal ${i}`}</span>
              <input value={r} onChange={(e) => set('sinais', { ...cfg.sinais, rotulos: cfg.sinais.rotulos.map((x, k) => (k === i ? e.target.value : x)) })} />
            </label>
          ))}
        </div>
        <label className="asim__check"><input type="checkbox" checked={Boolean(cfg.sinais.permitirAdicionar)} onChange={(e) => set('sinais', { ...cfg.sinais, permitirAdicionar: e.target.checked })} /> Permitir que o corretor adicione sinais além dos {cfg.sinais.rotulos.length} fixos</label>
        {cfg.sinais.permitirAdicionar && (
          <label className="campo asim__curto"><span>Quantidade máxima de sinais</span><input inputMode="numeric" value={cfg.sinais.maximo} onChange={(e) => set('sinais', { ...cfg.sinais, maximo: e.target.value.replace(/\D/g, '') })} /></label>
        )}
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Anuais (dezembro)</legend>
        <label className="asim__check"><input type="checkbox" checked={Boolean(cfg.anuais.habilitado)} onChange={(e) => set('anuais', { ...cfg.anuais, habilitado: e.target.checked })} /> Permitir anuais</label>
        <div className="asim__grade">
          <label className="campo"><span>Limite por anual (% da renda mensal)</span>
            <input inputMode="decimal" value={String(Math.round(cfg.anuais.limiteRenda * 10000) / 100).replace('.', ',')} onChange={(e) => set('anuais', { ...cfg.anuais, limiteRenda: (numOuNulo(e.target.value) ?? 0) / 100 })} />
          </label>
          <label className="campo"><span>Dia do vencimento em dezembro</span>
            <input inputMode="numeric" value={cfg.anuais.dia} onChange={(e) => set('anuais', { ...cfg.anuais, dia: Math.min(31, Number(e.target.value.replace(/\D/g, '')) || 1) })} />
          </label>
        </div>
        <p className="admin-dica">Regras fixas: vencimento só em dezembro, só até a entrega, e o valor sai do saldo a parcelar.</p>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Correção das parcelas (só no admin)</legend>
        <p className="admin-dica admin-dica--bloco">Taxas usadas pelo motor financeiro nas simulações novas. O corretor não vê estes campos; cada simulação salva ou compartilhada guarda as taxas com que foi feita.</p>
        <div className="asim__grade">
          <label className="campo"><span>Correção pré-chaves (% ao mês)</span>
            <input inputMode="decimal" value={String(cfg.correcao.pre).replace('.', ',')} onChange={(e) => set('correcao', { ...cfg.correcao, pre: e.target.value.replace(',', '.') })} />
          </label>
          <label className="campo"><span>Correção pós-chaves (% ao mês)</span>
            <input inputMode="decimal" value={String(cfg.correcao.pos).replace('.', ',')} onChange={(e) => set('correcao', { ...cfg.correcao, pos: e.target.value.replace(',', '.') })} />
          </label>
        </div>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Fluxos e prazos</legend>
        <label className="asim__check"><input type="checkbox" checked={cfg.mostrarLinear} onChange={(e) => set('mostrarLinear', e.target.checked)} /> Exibir o fluxo linear na proposta e no PDF</label>
        <p className="admin-dica">Ocultar só esconde: o cálculo continua sendo feito para a análise de risco.</p>
        <div className="asim__grade">
          <label className="campo"><span>Prazos disponíveis (parcelas)</span><input value={textoPrazos} onChange={(e) => setTextoPrazos(e.target.value)} placeholder="ex.: 60, 72, 84" /></label>
          <label className="campo"><span>Prazo padrão</span>
            <select value={cfg.prazoPadrao} onChange={(e) => set('prazoPadrao', Number(e.target.value))}>{listaNumeros(textoPrazos).map((p) => <option key={p} value={p}>{p}x</option>)}</select>
          </label>
          <label className="campo"><span>Faixas do escalonado disponíveis</span><input value={textoFaixas} onChange={(e) => setTextoFaixas(e.target.value)} placeholder="ex.: 1, 2, 3, 4" /></label>
          <label className="campo"><span>Faixas padrão</span>
            <select value={cfg.faixasPadrao} onChange={(e) => set('faixasPadrao', Number(e.target.value))}>{listaNumeros(textoFaixas).map((f) => <option key={f} value={f}>{f}</option>)}</select>
          </label>
        </div>
        <label className="asim__check"><input type="checkbox" checked={Boolean(cfg.permitirPrazoPersonalizado)} onChange={(e) => set('permitirPrazoPersonalizado', e.target.checked)} /> Permitir prazo personalizado</label>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Campos</legend>
        <p className="admin-dica admin-dica--bloco">Campos obrigatórios: enquanto faltarem, o simulador avisa e não gera o PDF.</p>
        <div className="asim__checks">
          {Object.entries(CAMPOS_OBRIGATORIOS).map(([k, r]) => (
            <label key={k} className="asim__check"><input type="checkbox" checked={Boolean(cfg.camposObrigatorios[k])} onChange={(e) => set('camposObrigatorios', { ...cfg.camposObrigatorios, [k]: e.target.checked })} /> {r}</label>
          ))}
        </div>
        <h4 className="asim__sub">Campos adicionais (em Dados do cliente)</h4>
        {cfg.camposAdicionais.map((c, i) => (
          <div key={c.id} className="asim__linha">
            <input value={c.rotulo} onChange={(e) => setItem('camposAdicionais', i, 'rotulo', e.target.value)} aria-label="Nome do campo" placeholder="Nome do campo" />
            <label className="asim__check"><input type="checkbox" checked={Boolean(c.obrigatorio)} onChange={(e) => setItem('camposAdicionais', i, 'obrigatorio', e.target.checked)} /> Obrigatório</label>
            <button type="button" className="asim__excluir" onClick={() => remover('camposAdicionais', i)} aria-label={`Excluir ${c.rotulo}`}><Icon name="close" size={15} /></button>
          </div>
        ))}
        <button type="button" className="btn btn--ghost" onClick={() => set('camposAdicionais', [...cfg.camposAdicionais, { id: idNovo('campo', cfg.camposAdicionais.map((x) => x.id)), rotulo: '', obrigatorio: false }])}>+ Campo adicional</button>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Ordem das seções</legend>
        <ol className="asim__ordem">
          {cfg.ordemSecoes.map((k, i) => (
            <li key={k}><span>{SECOES[k]}</span><Ordem onSubir={() => subir('ordemSecoes', i, -1)} onDescer={() => subir('ordemSecoes', i, 1)} /></li>
          ))}
        </ol>
        <p className="admin-dica">Os fluxos, o resumo e a análise de risco ficam sempre depois das seções de preenchimento.</p>
        <button type="button" className="btn btn--ghost" onClick={() => {
          setCfg({ ...CONFIG_PADRAO });
          setTextoPrazos(CONFIG_PADRAO.prazos.join(', '));
          setTextoFaixas(CONFIG_PADRAO.faixas.join(', '));
        }}>Voltar tudo ao padrão</button>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Histórico de alterações</legend>
        {!historico && <p className="admin-dica">Carregando…</p>}
        {historico?.erro && <p className="admin-erro">{historico.erro}</p>}
        {Array.isArray(historico) && (historico.length === 0 ? <p className="admin-dica">Nenhuma alteração registrada ainda.</p> : (
          <div className="asim__tabela">
            <table>
              <thead><tr><th>Data</th><th>Usuário</th><th>Configuração alterada</th></tr></thead>
              <tbody>{historico.map((h) => <tr key={h.id}><td>{quando(h.criado_em)}</td><td>{h.usuario}</td><td>{h.chaves.map((k) => NOMES_CONFIG[k] || k).join(', ')}</td></tr>)}</tbody>
            </table>
          </div>
        ))}
      </fieldset>

      <div className="admin-rodape">
        {aviso && <p className={aviso.erro ? 'admin-erro' : 'admin-ok'}>{aviso.texto}</p>}
        <button type="submit" className="btn btn--primary" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar e publicar'}</button>
      </div>
    </form>
  );
}

function Ordem({ onSubir, onDescer }) {
  return (
    <span className="asim__setas">
      <button type="button" onClick={onSubir} aria-label="Subir">▲</button>
      <button type="button" onClick={onDescer} aria-label="Descer">▼</button>
    </span>
  );
}
