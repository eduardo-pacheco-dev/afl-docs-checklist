import { useMemo, useState } from 'react';
import {
  Button,
  Dropdown,
  InlineNotification,
  Modal,
  Search,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  TextArea,
  TextInput,
  Tile,
} from '@carbon/react';
import {
  Add,
  ArrowRight,
  Catalog,
  CheckmarkFilled,
  Task,
  TrashCan,
  WarningAlt,
} from '@carbon/icons-react';
import { useNavigate } from 'react-router-dom';
import type { Checklist, Template } from '../types';
import { useData } from '../context/DataContext';
import { useNotifications } from '../context/NotificationContext';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { ChecklistStatusTag } from '../components/StatusTag';
import { ReviewBar } from '../components/ReviewBar';
import { formatDateTime, relativeTime } from '../lib/format';

type StatusFilter = 'todos' | 'em_andamento' | 'concluido';

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'todos', label: 'Todos os status' },
  { id: 'em_andamento', label: 'Em andamento' },
  { id: 'concluido', label: 'Concluídos' },
];

export function ChecklistsPage() {
  const navigate = useNavigate();
  const { checklists, templates, createChecklist, deleteChecklist, refreshing, refreshAll } = useData();
  const { notify } = useNotifications();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [newOpen, setNewOpen] = useState(false);
  const [template, setTemplate] = useState<Template | null>(null);
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<Checklist | null>(null);
  const [deleting, setDeleting] = useState(false);

  const stats = useMemo(() => {
    const inProgress = checklists.filter((checklist) => checklist.status === 'em_andamento');
    const completed = checklists.filter((checklist) => checklist.status === 'concluido');
    const rejected = checklists.reduce(
      (total, checklist) => total + checklist.items.filter((item) => item.status === 'reprovado').length,
      0,
    );
    return { inProgress: inProgress.length, completed: completed.length, rejected, templates: templates.length };
  }, [checklists, templates]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return checklists.filter((checklist) => {
      const matchesStatus = statusFilter === 'todos' || checklist.status === statusFilter;
      const matchesSearch =
        !term ||
        [checklist.title, checklist.assignee, checklist.templateName].some((value) =>
          value.toLocaleLowerCase('pt-BR').includes(term),
        );
      return matchesStatus && matchesSearch;
    });
  }, [checklists, search, statusFilter]);

  const openNewModal = () => {
    const first = templates[0] ?? null;
    setTemplate(first);
    setTitle('');
    setAssignee('');
    setNotes('');
    setFormError(null);
    setNewOpen(true);
  };

  const selectTemplate = (selected: Template | null) => {
    setTemplate(selected);
    if (selected && !title.trim()) {
      setTitle(selected.name);
    }
  };

  const handleCreate = async () => {
    if (!template) {
      setFormError('Selecione um template.');
      return;
    }
    if (!title.trim()) {
      setFormError('Informe um título para o checklist.');
      return;
    }

    setCreating(true);
    setFormError(null);
    try {
      const created = await createChecklist({
        templateId: template.id,
        title,
        assignee,
        notes,
      });
      setNewOpen(false);
      notify('success', 'Checklist criado', `${created.items.length} itens foram carregados a partir do template.`);
      navigate(`/checklists/${created.id}`);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Não foi possível criar o checklist.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteChecklist(toDelete.id);
      notify('success', 'Checklist excluído', `“${toDelete.title}” foi removido. O histórico foi preservado.`);
      setToDelete(null);
    } catch (caught) {
      notify('error', 'Falha ao excluir', caught instanceof Error ? caught.message : 'Tente novamente.');
    } finally {
      setDeleting(false);
    }
  };

  const noTemplates = templates.length === 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="AFL Docs Checklist"
        title="Checklists"
        description="Acompanhe as avaliações em andamento, aprove ou reprove cada item e mantenha o histórico de decisões."
        actions={
          noTemplates ? (
            <Button kind="primary" renderIcon={Add} onClick={() => navigate('/templates/novo')}>
              Criar template
            </Button>
          ) : (
            <Button kind="primary" renderIcon={Add} onClick={openNewModal}>
              Novo checklist
            </Button>
          )
        }
      />

      <section className="stat-grid" aria-label="Resumo">
        <Tile className="stat-tile stat-tile--blue">
          <div className="stat-icon">
            <Task size={20} />
          </div>
          <div>
            <p className="stat-label">Em andamento</p>
            <p className="stat-value">{stats.inProgress}</p>
          </div>
        </Tile>
        <Tile className="stat-tile stat-tile--green">
          <div className="stat-icon">
            <CheckmarkFilled size={20} />
          </div>
          <div>
            <p className="stat-label">Concluídos</p>
            <p className="stat-value">{stats.completed}</p>
          </div>
        </Tile>
        <Tile className="stat-tile stat-tile--red">
          <div className="stat-icon">
            <WarningAlt size={20} />
          </div>
          <div>
            <p className="stat-label">Itens reprovados</p>
            <p className="stat-value">{stats.rejected}</p>
          </div>
        </Tile>
        <Tile className="stat-tile stat-tile--gray">
          <div className="stat-icon">
            <Catalog size={20} />
          </div>
          <div>
            <p className="stat-label">Templates</p>
            <p className="stat-value">{stats.templates}</p>
          </div>
        </Tile>
      </section>

      {noTemplates ? (
        <EmptyState
          icon={Catalog}
          title="Crie seu primeiro template"
          description="Templates definem os itens que serão avaliados em cada checklist. Depois de criar um, você poderá gerar quantos checklists precisar."
          actionLabel="Criar template"
          onAction={() => navigate('/templates/novo')}
        />
      ) : checklists.length === 0 ? (
        <EmptyState
          icon={Task}
          title="Nenhum checklist criado"
          description="Escolha um template para gerar um checklist e comece a aprovar ou reprovar os itens."
          actionLabel="Novo checklist"
          onAction={openNewModal}
        />
      ) : (
        <section className="list-section" aria-label="Lista de checklists">
          <div className="toolbar">
            <Search
              size="lg"
              labelText="Buscar checklists"
              placeholder="Buscar por título, responsável ou template"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="toolbar-search"
            />
            <Dropdown
              id="status-filter"
              titleText=""
              label="Filtrar por status"
              size="lg"
              items={STATUS_FILTERS}
              itemToString={(item) => item?.label ?? ''}
              selectedItem={STATUS_FILTERS.find((item) => item.id === statusFilter) ?? STATUS_FILTERS[0]}
              onChange={({ selectedItem }) => setStatusFilter(selectedItem?.id ?? 'todos')}
              className="toolbar-filter"
            />
            <Button kind="ghost" size="lg" onClick={() => void refreshAll()} disabled={refreshing}>
              {refreshing ? 'Atualizando…' : 'Atualizar'}
            </Button>
          </div>

          <Table size="lg" useZebraStyles aria-label="Checklists">
            <TableHead>
              <TableRow>
                <TableHeader>Checklist</TableHeader>
                <TableHeader>Responsável</TableHeader>
                <TableHeader>Avaliação</TableHeader>
                <TableHeader>Status</TableHeader>
                <TableHeader>Atualizado</TableHeader>
                <TableHeader>Ações</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((checklist) => {
                const rejected = checklist.items.filter((item) => item.status === 'reprovado').length;
                return (
                  <TableRow key={checklist.id}>
                    <TableCell>
                      <div className="cell-title">
                        <button
                          type="button"
                          className="cell-title-link"
                          onClick={() => navigate(`/checklists/${checklist.id}`)}
                        >
                          {checklist.title}
                        </button>
                        <span className="cell-subtitle">{checklist.templateName}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className={checklist.assignee ? '' : 'cell-muted'}>{checklist.assignee || 'Sem responsável'}</span>
                    </TableCell>
                    <TableCell>
                      <div className="table-review">
                        <ReviewBar items={checklist.items} compact />
                        <div className="table-review-meta">
                          <span>
                            {checklist.items.filter((item) => item.status !== 'pendente').length}/{checklist.items.length}{' '}
                            avaliados
                          </span>
                          {rejected > 0 && (
                            <Tag type="red" size="sm">
                              {rejected} reprovado{rejected > 1 ? 's' : ''}
                            </Tag>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <ChecklistStatusTag status={checklist.status} />
                    </TableCell>
                    <TableCell>
                      <span title={formatDateTime(checklist.updatedAt)}>{relativeTime(checklist.updatedAt)}</span>
                    </TableCell>
                    <TableCell>
                      <div className="row-actions">
                        <Button
                          kind="ghost"
                          size="sm"
                          renderIcon={ArrowRight}
                          onClick={() => navigate(`/checklists/${checklist.id}`)}
                        >
                          Abrir
                        </Button>
                        <Button
                          kind="ghost"
                          size="sm"
                          hasIconOnly
                          renderIcon={TrashCan}
                          iconDescription="Excluir checklist"
                          onClick={() => setToDelete(checklist)}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {filtered.length === 0 && (
            <div className="table-empty">
              <p>Nenhum checklist encontrado com os filtros atuais.</p>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('todos');
                }}
              >
                Limpar filtros
              </Button>
            </div>
          )}
        </section>
      )}

      <Modal
        open={newOpen}
        modalHeading="Novo checklist"
        modalLabel="A partir de um template"
        primaryButtonText={creating ? 'Criando…' : 'Criar checklist'}
        secondaryButtonText="Cancelar"
        primaryButtonDisabled={creating || !template || !title.trim()}
        onRequestSubmit={() => void handleCreate()}
        onRequestClose={() => setNewOpen(false)}
      >
        {formError && (
          <InlineNotification
            kind="error"
            title="Revise os dados"
            subtitle={formError}
            lowContrast
            hideCloseButton
            className="modal-notification"
          />
        )}
        <div className="modal-form">
          <Dropdown
            id="template-select"
            titleText="Template"
            label="Selecione um template"
            items={templates}
            itemToString={(item) => item?.name ?? ''}
            selectedItem={template}
            onChange={({ selectedItem }) => selectTemplate(selectedItem ?? null)}
          />
          <TextInput
            id="checklist-title"
            labelText="Título do checklist"
            placeholder="Ex.: Release 2026.12 — Homologação"
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
          />
          <TextInput
            id="checklist-assignee"
            labelText="Responsável (opcional)"
            placeholder="Nome de quem vai conduzir o checklist"
            value={assignee}
            maxLength={120}
            onChange={(event) => setAssignee(event.target.value)}
          />
          <TextArea
            id="checklist-notes"
            labelText="Observações (opcional)"
            placeholder="Contexto, prazo, links relevantes…"
            value={notes}
            rows={3}
            maxLength={1000}
            onChange={(event) => setNotes(event.target.value)}
          />
          {template && (
            <div className="template-hint">
              <Tag type="gray">{template.category || 'Sem categoria'}</Tag>
              <span>
                {template.items.length} itens em {new Set(template.items.map((item) => item.section)).size} seções
              </span>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(toDelete)}
        heading="Excluir checklist?"
        label="Ação permanente"
        confirmText="Excluir"
        danger
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setToDelete(null)}
      >
        <p>
          O checklist <strong>{toDelete?.title}</strong> e seus itens serão removidos. O histórico de ações será
          mantido para auditoria.
        </p>
      </ConfirmModal>
    </div>
  );
}
