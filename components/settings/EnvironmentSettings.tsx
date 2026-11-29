/**
 * Environment Settings Component
 * Manage environment variables
 */
import React, { useState, useEffect, useCallback } from 'react';
import { Pencil, Trash2 } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';

interface EnvironmentVariable {
  key: string;
  value: string;
  isSecret?: boolean;
}

interface EnvironmentSettingsProps {
  projectId: string;
}

export function EnvironmentSettings({ projectId }: EnvironmentSettingsProps) {
  const [variables, setVariables] = useState<EnvironmentVariable[]>([]);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [isSecret, setIsSecret] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadEnvironmentVariables = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/env/${projectId}`);
      if (response.ok) {
        const data = await response.json();
        setVariables(data || []);
      }
    } catch (error) {
      console.error('Failed to load environment variables:', error);
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadEnvironmentVariables();
  }, [loadEnvironmentVariables]);

  const handleAdd = async () => {
    if (!newKey || !newValue) return;

    const newVar: EnvironmentVariable = {
      key: newKey,
      value: newValue,
      isSecret
    };

    try {
      const response = await fetch(`${API_BASE}/api/env/${projectId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: newVar.key,
          value: newVar.value,
          scope: 'runtime',
          var_type: 'string',
          is_secret: newVar.isSecret || false
        })
      });

      if (response.ok) {
        setVariables([...variables, newVar]);
        setNewKey('');
        setNewValue('');
        setIsSecret(false);
      }
    } catch (error) {
      console.error('Failed to add environment variable:', error);
    }
  };

  const handleUpdate = async (index: number, variable: EnvironmentVariable) => {
    try {
      const response = await fetch(`${API_BASE}/api/env/${projectId}/${variable.key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: variable.value })
      });

      if (response.ok) {
        const updated = [...variables];
        updated[index] = variable;
        setVariables(updated);
        setEditingIndex(null);
      }
    } catch (error) {
      console.error('Failed to update environment variable:', error);
    }
  };

  const handleDelete = async (index: number, key: string) => {
    if (!confirm(`Delete environment variable "${key}"?`)) return;

    try {
      const response = await fetch(`${API_BASE}/api/env/${projectId}/${key}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        setVariables(variables.filter((_, i) => i !== index));
      }
    } catch (error) {
      console.error('Failed to delete environment variable:', error);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h3 className="text-lg font-medium text-gray-900 mb-4">
          Environment Variables
        </h3>

        {/* Variables List */}
        <div className="space-y-2 mb-6">
          {isLoading ? (
            <div className="animate-delayed-fade-in text-sm text-gray-500">Loading…</div>
          ) : variables.length === 0 ? (
            <div className="text-gray-500 text-sm">No environment variables configured</div>
          ) : (
            variables.map((variable, index) => (
              <div
                key={index}
                className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg"
              >
                {editingIndex === index ? (
                  <>
                    <input
                      type="text"
                      value={variable.key}
                      onChange={(e) => {
                        const updated = [...variables];
                        updated[index] = { ...variable, key: e.target.value };
                        setVariables(updated);
                      }}
                      className="flex-1 px-2 py-1 border border-gray-300 rounded "
                    />
                    <input
                      type={variable.isSecret ? 'password' : 'text'}
                      value={variable.value}
                      onChange={(e) => {
                        const updated = [...variables];
                        updated[index] = { ...variable, value: e.target.value };
                        setVariables(updated);
                      }}
                      className="flex-1 px-2 py-1 border border-gray-300 rounded "
                    />
                    <button
                      onClick={() => handleUpdate(index, variable)}
                      className="rounded-lg bg-gray-900 px-3 py-1 text-sm font-medium text-white transition-colors hover:bg-gray-700"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setEditingIndex(null)}
                      className="rounded-lg px-3 py-1 text-sm text-gray-600 transition-colors hover:bg-gray-100"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <span className="font-mono text-sm text-gray-700 ">
                      {variable.key}
                    </span>
                    <span className="text-gray-400">=</span>
                    <span className="flex-1 font-mono text-sm text-gray-600 ">
                      {variable.isSecret ? '••••••••' : variable.value}
                    </span>
                    {variable.isSecret && (
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                        Secret
                      </span>
                    )}
                    <button
                      onClick={() => setEditingIndex(index)}
                      className="p-1 text-gray-400 hover:text-gray-600"
                      title="Edit"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(index, variable.key)}
                      className="p-1 text-gray-400 hover:text-red-600"
                      title="Delete"
                    >
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        {/* Add New Variable */}
        <div className="border-t border-gray-200 pt-6">
          <h4 className="text-sm font-medium text-gray-700 mb-3">
            Add New Variable
          </h4>
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="KEY"
                value={newKey}
                onChange={(e) => {
                  const value = e.target.value;
                  // Only allow letters, numbers, and underscores, convert to uppercase
                  const cleaned = value
                    .replace(/[^a-zA-Z0-9_]/g, '') // Remove invalid characters instead of replacing with _
                    .toUpperCase();
                  setNewKey(cleaned);
                }}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/40 "
              />
              <input
                type={isSecret ? 'password' : 'text'}
                placeholder="Value"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/40 "
              />
            </div>
            
            <div className="flex items-center justify-between">
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSecret}
                  onChange={(e) => setIsSecret(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 accent-brand-500"
                />
                <span className="text-sm text-gray-700 ">
                  Mark as secret
                </span>
              </label>
              
              <button
                onClick={handleAdd}
                disabled={!newKey || !newValue}
                className="px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Add Variable
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
