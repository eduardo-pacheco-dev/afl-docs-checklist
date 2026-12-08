import { useMemo, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  Checkbox,
  InlineNotification,
  Tag,
  TextArea,
  TextInput,
  Tile,
} from '@carbon/react';
import { Add, ArrowLeft, ChevronDown, ChevronUp, Save, TrashCan } from '@carbon/icons-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useNotifications } from '../context/NotificationContext';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { formatDateTime } from '../lib/format';
import type { TemplateItemInput } from '../types';

interface DraftItem {
  key: string;
  section: string;
  title: string;
  description: string;
  required: boolean;
}

function makeKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `item-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function emptyItem(section = 'Geral'): DraftItem {
  return { key: makeKey(), section, title: '', description: '', required: false };
}

export function TemplateEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getTemplate, saveTemplate } = useData();
  const { notify } = useNotifications();
  const existing = id ? getTemplate(id) : undefined;
  const isEditing = Boolean(id);

  const [name, setName] = useState(existing?.name ?? '');
  const [category, setCategory] = useState(existing?.category ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [items, setItems] = useState<DraftItem[]>(() =>
    existing
      ? existing.items.map((item) => ({
          key: item.id,
          section: item.section,
          title: item.title,
          description: item.description,
          required: item.required,
        }))
      : [emptyItem('Geral')],
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const sections = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((item) => {
      const section = item.section.trim() || 'Geral';
      map.set(section, (map.get(section) ?? 0) + 1);
    });
    return Array.from(map.entries());
  }, [items]);

  const requiredCount = items.filter((item) => item.required && item.title.trim()).length;

  if (isEditing && !existing) {
    return (
      <div className="page">
        <PageHeader eyebrow="Template" title="Template não encontrado" />
        <EmptyState
          icon={TrashCan}
          title="Este template não existe mais"
          description="Ele pode ter sido excluído. Volte para a lista e escolha outro template."
          actionLabel="Voltar para templates"
          onAction={() => navigate('/templates')}
        />
      </div>
    );
  }

  const updateItem = (key: string, patch: Partial<DraftItem>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const addItem = () => {
    const lastSection = items.length > 0 ? items[items.length - 1].section : 'Geral';
    setItems((current) => [...current, emptyItem(lastSection || 'Geral')]);
  };

  const removeItem = (key: string) => {
    setItems((current) => current.filter((item) => item.key !== key));
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setFormError('Informe o nome do template.');
      return;
    }
    if (items.length === 0) {
      setFormError('Adicione pelo menos um item ao template.');
      return;
    }
    if (items.some((item) => !item.title.trim())) {
      setFormError('Preencha o título de todos os itens ou remova os itens vazios.');
      return;
    }

    const payloadItems: TemplateItemInput[] = items.map((item, index) => ({
      id: existing?.items.find((entry) => entry.id === item.key)?.id,
      section: item.section.trim() || 'Geral',
      title: item.title.trim(),
      description: item.description.trim(),
      required: item.required,
      order: index,
    }));

    setSaving(true);
    setFormError(null);
    try {
      await saveTemplate({
        id: existing?.id,
        name,
        category,
        description,
        items: payloadItems,
      });
      notify(
        'success',
        isEditing ? 'Template atualizado' : 'Template criado',
        'Checklists existentes não são alterados: eles mantêm a cópia dos itens do momento da criação.',
      );
      navigate('/templates');
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Não foi possível salvar o template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <Breadcrumb className="page-breadcrumb" noTrailingSlash>
        <BreadcrumbItem href="#/templates">Templates</BreadcrumbItem>
        <BreadcrumbItem isCurrentPage>{isEditing ? 'Editar template' : 'Novo template'}</BreadcrumbItem>
      </Breadcrumb>

      <PageHeader
        eyebrow={isEditing ? 'Editar template' : 'Novo template'}
        title={name.trim() || (isEditing ? 'Editar template' : 'Novo template')}
        description="Defina as seções e os itens que poderão ser aprovados ou reprovados em cada checklist."
        actions={
          <>
            <Button kind="secondary" onClick={() => navigate('/templates')} disabled={saving}>
              Cancelar
            </Button>
            <Button kind="primary" renderIcon={Save} onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar template'}
            </Button>
          </>
        }
      />

      {formError && (
        <InlineNotification
          kind="error"
          title="Não foi possível salvar"
          subtitle={formError}
          lowContrast
          onCloseButtonClick={() => setFormError(null)}
          className="page-notification"
        />
      )}

      <div className="editor-grid">
        <div className="editor-main">
          <Tile className="editor-card">
            <h2 className="card-heading">Informações do template</h2>
            <div className="form-grid">
              <TextInput
                id="template-name"
                labelText="Nome do template"
                placeholder="Ex.: Publicação de documentação"
                value={name}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
              />
              <TextInput
                id="template-category"
                labelText="Categoria"
                placeholder="Ex.: Documentação, Qualidade, Segurança"
                value={category}
                maxLength={60}
                onChange={(event) => setCategory(event.target.value)}
              />
              <div className="form-grid-full">
                <TextArea
                  id="template-description"
                  labelText="Descrição"
                  placeholder="Explique quando este template deve ser usado."
                  value={description}
                  rows={2}
                  maxLength={500}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </div>
          </Tile>

          <Tile className="editor-card">
            <div className="card-heading-row">
              <div>
                <h2 className="card-heading">Itens do checklist</h2>
                <p className="card-subheading">
                  {items.length} {items.length === 1 ? 'item' : 'itens'} · a ordem aqui define a ordem de exibição
                </p>
              </div>
              <Button kind="tertiary" size="sm" renderIcon={Add} onClick={addItem}>
                Adicionar item
              </Button>
            </div>

            <div className="editor-items">
              {items.map((item, index) => (
                <div className="editor-item" key={item.key}>
                  <div className="editor-item-head">
                    <span className="editor-item-index">{String(index + 1).padStart(2, '0')}</span>
                    <Tag type="outline" size="sm">
                      {item.section.trim() || 'Geral'}
                    </Tag>
                    {item.required && (
                      <Tag type="red" size="sm">
                        Obrigatório
                      </Tag>
                    )}
                    <div className="editor-item-actions">
                      <Button
                        kind="ghost"
                        size="sm"
                        hasIconOnly
                        renderIcon={ChevronUp}
                        iconDescription="Mover para cima"
                        onClick={() => moveItem(index, -1)}
                        disabled={index === 0}
                      />
                      <Button
                        kind="ghost"
                        size="sm"
                        hasIconOnly
                        renderIcon={ChevronDown}
                        iconDescription="Mover para baixo"
                        onClick={() => moveItem(index, 1)}
                        disabled={index === items.length - 1}
                      />
                      <Button
                        kind="ghost"
                        size="sm"
                        hasIconOnly
                        renderIcon={TrashCan}
                        iconDescription="Remover item"
                        onClick={() => removeItem(item.key)}
                      />
                    </div>
                  </div>

                  <div className="form-grid editor-item-fields">
                    <TextInput
                      id={`section-${item.key}`}
                      labelText="Seção"
                      placeholder="Ex.: Conteúdo"
                      value={item.section}
                      maxLength={80}
                      onChange={(event) => updateItem(item.key, { section: event.target.value })}
                    />
                    <div className="form-grid-wide">
                      <TextInput
                        id={`title-${item.key}`}
                        labelText="Título do item"
                        placeholder="Ex.: Revisão técnica concluída"
                        value={item.title}
                        maxLength={200}
                        onChange={(event) => updateItem(item.key, { title: event.target.value })}
                      />
                    </div>
                    <div className="form-grid-full">
                      <TextArea
                        id={`description-${item.key}`}
                        labelText="Critério / descrição (opcional)"
                        placeholder="O que precisa ser verificado para aprovar este item?"
                        value={item.description}
                        rows={2}
                        maxLength={600}
                        onChange={(event) => updateItem(item.key, { description: event.target.value })}
                      />
                    </div>
                    <div className="form-grid-full">
                      <Checkbox
                        id={`required-${item.key}`}
                        labelText="Item obrigatório para concluir o checklist"
                        checked={item.required}
                        onChange={(event) => updateItem(item.key, { required: event.target.checked })}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {items.length === 0 && (
              <div className="editor-empty">
                <p>Nenhum item no template. Adicione o primeiro item para continuar.</p>
                <Button kind="tertiary" size="sm" renderIcon={Add} onClick={addItem}>
                  Adicionar item
                </Button>
              </div>
            )}

            <div className="editor-add-row">
              <Button kind="ghost" size="md" renderIcon={Add} onClick={addItem}>
                Adicionar outro item
              </Button>
            </div>
          </Tile>

          <div className="editor-footer">
            <Button kind="secondary" renderIcon={ArrowLeft} onClick={() => navigate('/templates')} disabled={saving}>
              Voltar
            </Button>
            <Button kind="primary" renderIcon={Save} onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar template'}
            </Button>
          </div>
        </div>

        <aside className="editor-aside">
          <Tile className="editor-summary">
            <h2 className="card-heading">Resumo</h2>
            <dl className="summary-list">
              <div>
                <dt>Itens</dt>
                <dd>{items.length}</dd>
              </div>
              <div>
                <dt>Obrigatórios</dt>
                <dd>{requiredCount}</dd>
              </div>
              <div>
                <dt>Seções</dt>
                <dd>{sections.length}</dd>
              </div>
            </dl>

            <div className="summary-sections">
              <h3>Seções</h3>
              {sections.length === 0 ? (
                <p className="cell-muted">Nenhuma seção ainda.</p>
              ) : (
                <ul>
                  {sections.map(([section, count]) => (
                    <li key={section}>
                      <span>{section}</span>
                      <Tag type="outline" size="sm">
                        {count}
                      </Tag>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {existing && (
              <p className="summary-footnote">Última atualização: {formatDateTime(existing.updatedAt)}</p>
            )}
            <div className="summary-note">
              Ao editar um template, os checklists existentes permanecem com os itens originais.
            </div>
          </Tile>
        </aside>
      </div>
    </div>
  );
}
