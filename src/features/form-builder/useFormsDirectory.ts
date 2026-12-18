import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/components/ui/toast';
import { apiFetch } from '@/lib/api';
import type { FormDirectoryItem } from './types';
import { buildNewFormTemplate, type NewFormTemplate } from './newFormTemplates';

interface FormsDirectoryOptions {
  /** Key of the form open in the editor. */
  activeFormKey: string;
  /** True while the open form has changes that are not saved yet; switching is refused then. */
  hasUnsavedWork: () => boolean;
}

/**
 * The Form Builder's "All Forms" directory and "New Form" dialog: listing, filtering,
 * switching, creating and deleting form templates.
 */
export function useFormsDirectory({ activeFormKey, hasUnsavedWork }: FormsDirectoryOptions) {
  const navigate = useNavigate();
  const { success: toastSuccess, error: toastError, warning: toastWarning } = useToast();

  const [availableForms, setAvailableForms] = useState<FormDirectoryItem[]>([]);
  const [formsDirectoryOpen, setFormsDirectoryOpen] = useState(false);
  const [formsDirectorySearch, setFormsDirectorySearch] = useState('');
  const [formsDirectoryFilter, setFormsDirectoryFilter] = useState<'all' | 'published' | 'draft'>(
    'all',
  );
  const [formsDirectorySort, setFormsDirectorySort] = useState<
    'name-asc' | 'name-desc' | 'versions'
  >('name-asc');
  const [formToDelete, setFormToDelete] = useState<FormDirectoryItem | null>(null);
  const [isDeletingForm, setIsDeletingForm] = useState(false);
  const [newFormModalOpen, setNewFormModalOpen] = useState(false);
  const [newFormTitle, setNewFormTitle] = useState('');
  const [newFormKey, setNewFormKey] = useState('');
  const [newFormVersionName, setNewFormVersionName] = useState('');
  const [newFormTemplate, setNewFormTemplate] = useState<NewFormTemplate>('blank');
  const [isCreatingForm, setIsCreatingForm] = useState(false);
  const [isKeyManuallyEdited, setIsKeyManuallyEdited] = useState(false);

  const loadAvailableForms = useCallback(async () => {
    try {
      const response = await apiFetch('/api/forms');
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          setAvailableForms(data);
        }
      }
    } catch {
      // silently ignore fallback
    }
  }, []);

  useEffect(() => {
    void loadAvailableForms();
  }, [loadAvailableForms]);

  const deleteForm = async () => {
    if (!formToDelete) return;
    if (formToDelete.key === 'tsrf') {
      toastWarning('The TSRF template is a core system form and cannot be deleted.');
      setFormToDelete(null);
      return;
    }
    setIsDeletingForm(true);
    try {
      const response = await apiFetch(
        `/api/forms/${encodeURIComponent(formToDelete.id || formToDelete.key)}`,
        {
          method: 'DELETE',
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toastError(data.error || 'Failed to delete form template.');
        return;
      }
      toastSuccess(`Form "${formToDelete.name}" deleted successfully.`);
      const deletedKey = formToDelete.key;
      setFormToDelete(null);
      await loadAvailableForms();
      if (deletedKey === activeFormKey) {
        navigate('/form-builder');
      }
    } catch (error) {
      toastError((error as Error).message || 'Failed to delete form template.');
    } finally {
      setIsDeletingForm(false);
    }
  };

  const allFormsList = useMemo(() => {
    const list = [...availableForms];
    if (!list.some((f) => f.key === 'tsrf')) {
      list.unshift({
        id: 'tsrf-def',
        key: 'tsrf',
        name: 'Transportation Service Request Form',
        versionCount: 1,
        publishedVersion: 1,
        publishedVersionName: 'Standard',
        hasDraft: false,
        latestVersion: 1,
      });
    }
    return list;
  }, [availableForms]);

  const formsDirectoryCounts = useMemo(() => {
    const total = allFormsList.length;
    const published = allFormsList.filter((f) => Boolean(f.publishedVersion)).length;
    const draft = allFormsList.filter((f) => !f.publishedVersion).length;
    return { total, published, draft };
  }, [allFormsList]);

  const filteredFormsDirectory = useMemo(() => {
    let list = [...allFormsList];

    // Status filter
    if (formsDirectoryFilter === 'published') {
      list = list.filter((f) => Boolean(f.publishedVersion));
    } else if (formsDirectoryFilter === 'draft') {
      list = list.filter((f) => !f.publishedVersion);
    }

    // Text search filter
    if (formsDirectorySearch.trim()) {
      const q = formsDirectorySearch.toLowerCase();
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.key.toLowerCase().includes(q) ||
          (f.publishedVersionName && f.publishedVersionName.toLowerCase().includes(q)),
      );
    }

    // Sorting
    if (formsDirectorySort === 'name-desc') {
      list.sort((a, b) => b.name.localeCompare(a.name));
    } else if (formsDirectorySort === 'versions') {
      list.sort((a, b) => b.versionCount - a.versionCount);
    } else {
      list.sort((a, b) => {
        if (a.key === 'tsrf') return -1;
        if (b.key === 'tsrf') return 1;
        const isTestA = a.key.startsWith('test-form-') || a.key.startsWith('invalid-form-');
        const isTestB = b.key.startsWith('test-form-') || b.key.startsWith('invalid-form-');
        if (isTestA !== isTestB) return isTestA ? 1 : -1;
        return a.name.localeCompare(b.name);
      });
    }

    return list;
  }, [allFormsList, formsDirectoryFilter, formsDirectorySearch, formsDirectorySort]);

  const switchForm = (targetKey: string) => {
    if (targetKey === activeFormKey) {
      setFormsDirectoryOpen(false);
      return;
    }
    if (hasUnsavedWork()) {
      toastWarning('Save current changes before switching forms.');
      return;
    }
    setFormsDirectoryOpen(false);
    const targetPath =
      targetKey === 'tsrf'
        ? '/form-builder'
        : `/form-builder/forms/${encodeURIComponent(targetKey)}`;
    navigate(targetPath);
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNewFormTitle(val);
    if (!isKeyManuallyEdited) {
      const slug = val
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      setNewFormKey(slug);
    }
  };

  const handleCreateNewForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const title = newFormTitle.trim();
    const key = newFormKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    if (!title) {
      toastWarning('Please enter a form name.');
      return;
    }
    if (!key) {
      toastWarning('Please enter a valid form key (identifier).');
      return;
    }

    setIsCreatingForm(true);
    try {
      const { schema: initialSchema, workflow: initialWorkflow } = buildNewFormTemplate(
        newFormTemplate,
        { key, title, versionName: newFormVersionName },
      );

      const response = await apiFetch('/api/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          name: title,
          versionName: initialSchema.versionName,
          schema: initialSchema,
          workflow: initialWorkflow,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? 'Failed to create new form.');
      }

      toastSuccess(`Form "${title}" created successfully!`);
      setNewFormModalOpen(false);
      setFormsDirectoryOpen(false);
      setNewFormTitle('');
      setNewFormKey('');
      setNewFormVersionName('');
      setIsKeyManuallyEdited(false);

      await loadAvailableForms();
      navigate(`/form-builder/forms/${encodeURIComponent(key)}`);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Unable to create form.');
    } finally {
      setIsCreatingForm(false);
    }
  };

  const openNewFormModal = () => {
    setFormsDirectoryOpen(false);
    setNewFormTitle('');
    setNewFormKey('');
    setNewFormVersionName('');
    setIsKeyManuallyEdited(false);
    setNewFormModalOpen(true);
  };

  return {
    availableForms,
    loadAvailableForms,
    allFormsList,
    formsDirectoryCounts,
    filteredFormsDirectory,
    formsDirectoryOpen,
    setFormsDirectoryOpen,
    formsDirectorySearch,
    setFormsDirectorySearch,
    formsDirectoryFilter,
    setFormsDirectoryFilter,
    formsDirectorySort,
    setFormsDirectorySort,
    switchForm,
    formToDelete,
    setFormToDelete,
    deleteForm,
    isDeletingForm,
    newFormModalOpen,
    setNewFormModalOpen,
    openNewFormModal,
    newFormTitle,
    newFormKey,
    setNewFormKey,
    newFormVersionName,
    setNewFormVersionName,
    newFormTemplate,
    setNewFormTemplate,
    setIsKeyManuallyEdited,
    handleTitleChange,
    handleCreateNewForm,
    isCreatingForm,
  };
}
