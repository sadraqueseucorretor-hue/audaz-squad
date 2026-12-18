import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listarPlanos, revogarPlano } from '../../services/api.js';
import { mensagemErro } from '../../services/admin.js';

// Admin → Planos compartilhados: links gerados no Simulador Audaz. Revogar tira o link do ar
// (quem abrir vê "link revogado"); as outras versões do mesmo plano continuam valendo.
export default function AdminPlanos() {
  const [planos, setPlanos] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [busca, setBusca] = useState('');

  const carregar = () => listarPlanos(200).then(setPlanos).catch((e) => { setPlanos([]); setAviso({ erro: true, texto: mensagemErro(e) }); });
  useEffect(() => { carregar(); }, []);

  async function revogar(p) {
    if (!window.confirm(`Revogar o link da versão ${p.versao} de "${p.cliente || 'sem nome'}"? Quem tiver esse link não vai mais conseguir abrir. Não dá para desfazer.`)) return;
    try {
      await revogarPlano(p.token);
      setAviso({ texto: `Link da versão ${p.versao} revogado.` });
      carregar();
    } catch (e) {
      setAviso({ erro: true, texto: mensagemErro(e) });
    }
  }

  const termo = busca.trim().toLowerCase();
  const lista = (planos || []).filter((p) => !termo || `${p.cliente} ${p.empreendimento} ${p.unidade}`.toLowerCase().includes(termo));
  // agrupa as versões do mesmo plano (raiz), mais recentes primeiro
  const grupos = [];
  lista.forEach((p) => {
    const g = grupos.find((x) => x.raiz === p.raiz);
    if (g) g.itens.push(p); else grupos.push({ raiz: p.raiz, itens: [p] });
  });

  return (
    <div className="admin-editor">
      <div className="admin__cabecalho">
        <div>
          <h1>Planos compartilhados</h1>
          <p>Links de planos gerados pelo botão “Compartilhar plano” do Simulador Audaz. Cada versão tem o próprio link; nenhuma versão é sobrescrita. Revogue um link para tirá-lo do ar.</p>
        </div>
      </div>
      {aviso && <p className={aviso.erro ? 'admin-erro' : 'admin-ok'} role="status">{aviso.texto}</p>}
      <fieldset className="admin-bloco">
        <legend>Links</legend>
        <input className="aplanos__busca" type="search" placeholder="Buscar por cliente, empreendimento ou unidade" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {planos == null ? <p>Carregando…</p> : grupos.length === 0 ? <p>Nenhum plano compartilhado.</p> : (
          <div className="arisco__tabela">
            <table>
              <thead><tr><th>Cliente</th><th>Empreendimento · unidade</th><th>Versão</th><th>Criada em</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {grupos.map((g) => g.itens.sort((a, b) => b.versao - a.versao).map((p, i) => (
                  <tr key={p.token} className={p.revogado ? 'arisco__nao' : ''}>
                    <td>{i === 0 ? (p.cliente || '—') : ''}</td>
                    <td>{i === 0 ? [p.empreendimento, p.unidade].filter(Boolean).join(' · ') || '—' : ''}</td>
                    <td>v{p.versao}</td>
                    <td>{p.criado_em ? new Date(p.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                    <td>{p.revogado ? 'Revogado' : 'Ativo'}</td>
                    <td className="aplanos__acoes">
                      {!p.revogado && <Link to={`/plano/${p.token}`} target="_blank" className="btn btn--ghost">Abrir</Link>}
                      {!p.revogado && <button type="button" className="btn btn--ghost" onClick={() => revogar(p)}>Revogar</button>}
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
      </fieldset>
    </div>
  );
}
