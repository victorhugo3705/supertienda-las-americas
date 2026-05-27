import { useState, useEffect } from 'react';
import { Building2, Plus, DollarSign, TrendingUp, TrendingDown, CreditCard as Edit, Trash2, Save, X, Calendar, FileText, CreditCard } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Bank {
  id: string;
  name: string;
  account_number: string;
  account_type: string;
  initial_balance: number;
  current_balance: number;
  active: boolean;
  notes: string;
  created_at: string;
}

interface BankTransaction {
  id: string;
  bank_id: string;
  transaction_type: 'deposit' | 'withdrawal';
  amount: number;
  description: string;
  reference_number: string;
  transaction_date: string;
  balance_before: number;
  balance_after: number;
  user_name: string;
  created_at: string;
}

export default function BankManagement() {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [selectedBank, setSelectedBank] = useState<Bank | null>(null);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [showBankForm, setShowBankForm] = useState(false);
  const [showTransactionForm, setShowTransactionForm] = useState(false);
  const [editingBank, setEditingBank] = useState<Bank | null>(null);

  const [bankForm, setBankForm] = useState({
    name: '',
    account_number: '',
    account_type: 'Corriente',
    initial_balance: '0',
    notes: ''
  });

  const [transactionForm, setTransactionForm] = useState({
    transaction_type: 'deposit' as 'deposit' | 'withdrawal',
    amount: '',
    description: '',
    reference_number: '',
    transaction_date: new Date().toISOString().split('T')[0]
  });

  useEffect(() => {
    loadBanks();
  }, []);

  useEffect(() => {
    if (selectedBank) {
      loadTransactions(selectedBank.id);
    }
  }, [selectedBank]);

  const loadBanks = async () => {
    const { data } = await supabase
      .from('banks')
      .select('*')
      .order('name');

    if (data) {
      setBanks(data);
    }
  };

  const loadTransactions = async (bankId: string) => {
    const { data } = await supabase
      .from('bank_transactions')
      .select('*')
      .eq('bank_id', bankId)
      .order('transaction_date', { ascending: false });

    if (data) {
      setTransactions(data);
    }
  };

  const handleSaveBank = async () => {
    if (!bankForm.name) {
      alert('El nombre del banco es obligatorio');
      return;
    }

    const initialBalance = parseFloat(bankForm.initial_balance) || 0;

    if (editingBank) {
      const { error } = await supabase
        .from('banks')
        .update({
          name: bankForm.name,
          account_number: bankForm.account_number,
          account_type: bankForm.account_type,
          notes: bankForm.notes,
          updated_at: new Date().toISOString()
        })
        .eq('id', editingBank.id);

      if (!error) {
        alert('Banco actualizado exitosamente');
      }
    } else {
      const { error } = await supabase
        .from('banks')
        .insert([{
          name: bankForm.name,
          account_number: bankForm.account_number,
          account_type: bankForm.account_type,
          initial_balance: initialBalance,
          current_balance: initialBalance,
          notes: bankForm.notes
        }]);

      if (!error) {
        alert('Banco registrado exitosamente');
      }
    }

    setShowBankForm(false);
    setEditingBank(null);
    setBankForm({
      name: '',
      account_number: '',
      account_type: 'Corriente',
      initial_balance: '0',
      notes: ''
    });
    loadBanks();
  };

  const handleSaveTransaction = async () => {
    if (!selectedBank) return;
    if (!transactionForm.amount || parseFloat(transactionForm.amount) <= 0) {
      alert('Ingrese un monto válido');
      return;
    }

    const amount = parseFloat(transactionForm.amount);
    const balanceBefore = selectedBank.current_balance;
    const balanceAfter = transactionForm.transaction_type === 'deposit'
      ? balanceBefore + amount
      : balanceBefore - amount;

    if (transactionForm.transaction_type === 'withdrawal' && balanceAfter < 0) {
      const confirm = window.confirm('Esta transacción dejará el balance en negativo. ¿Desea continuar?');
      if (!confirm) return;
    }

    const { error: transError } = await supabase
      .from('bank_transactions')
      .insert([{
        bank_id: selectedBank.id,
        transaction_type: transactionForm.transaction_type,
        amount: amount,
        description: transactionForm.description,
        reference_number: transactionForm.reference_number,
        transaction_date: transactionForm.transaction_date,
        balance_before: balanceBefore,
        balance_after: balanceAfter,
        user_name: 'Usuario'
      }]);

    if (transError) {
      alert('Error al registrar la transacción');
      return;
    }

    const { error: bankError } = await supabase
      .from('banks')
      .update({
        current_balance: balanceAfter,
        updated_at: new Date().toISOString()
      })
      .eq('id', selectedBank.id);

    if (!bankError) {
      alert('Transacción registrada exitosamente');
      setShowTransactionForm(false);
      setTransactionForm({
        transaction_type: 'deposit',
        amount: '',
        description: '',
        reference_number: '',
        transaction_date: new Date().toISOString().split('T')[0]
      });
      loadBanks();
      loadTransactions(selectedBank.id);
    }
  };

  const handleDeleteBank = async (bankId: string) => {
    if (!confirm('¿Está seguro de eliminar este banco? Se eliminarán todas sus transacciones.')) {
      return;
    }

    const { error } = await supabase
      .from('banks')
      .delete()
      .eq('id', bankId);

    if (!error) {
      alert('Banco eliminado exitosamente');
      if (selectedBank?.id === bankId) {
        setSelectedBank(null);
        setTransactions([]);
      }
      loadBanks();
    }
  };

  const handleEditBank = (bank: Bank) => {
    setEditingBank(bank);
    setBankForm({
      name: bank.name,
      account_number: bank.account_number || '',
      account_type: bank.account_type,
      initial_balance: bank.initial_balance.toString(),
      notes: bank.notes || ''
    });
    setShowBankForm(true);
  };

  const totalDeposits = transactions
    .filter(t => t.transaction_type === 'deposit')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalWithdrawals = transactions
    .filter(t => t.transaction_type === 'withdrawal')
    .reduce((sum, t) => sum + t.amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Building2 className="w-8 h-8 text-blue-600" />
          <h2 className="text-2xl font-bold text-gray-900">Administración de Bancos</h2>
        </div>
        <button
          onClick={() => {
            setShowBankForm(true);
            setEditingBank(null);
            setBankForm({
              name: '',
              account_number: '',
              account_type: 'Corriente',
              initial_balance: '0',
              notes: ''
            });
          }}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Nuevo Banco
        </button>
      </div>

      {showBankForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h3 className="text-xl font-bold text-gray-900">
                {editingBank ? 'Editar Banco' : 'Nuevo Banco'}
              </h3>
              <button
                onClick={() => {
                  setShowBankForm(false);
                  setEditingBank(null);
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nombre del Banco *
                </label>
                <input
                  type="text"
                  value={bankForm.name}
                  onChange={(e) => setBankForm({ ...bankForm, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="Ej: Banco Pichincha"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Número de Cuenta
                  </label>
                  <input
                    type="text"
                    value={bankForm.account_number}
                    onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tipo de Cuenta
                  </label>
                  <select
                    value={bankForm.account_type}
                    onChange={(e) => setBankForm({ ...bankForm, account_type: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Corriente">Corriente</option>
                    <option value="Ahorros">Ahorros</option>
                  </select>
                </div>
              </div>

              {!editingBank && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Balance Inicial
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={bankForm.initial_balance}
                    onChange={(e) => setBankForm({ ...bankForm, initial_balance: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Notas
                </label>
                <textarea
                  value={bankForm.notes}
                  onChange={(e) => setBankForm({ ...bankForm, notes: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  rows={3}
                />
              </div>
            </div>

            <div className="flex gap-3 p-6 border-t border-gray-200">
              <button
                onClick={handleSaveBank}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center justify-center gap-2"
              >
                <Save className="w-5 h-5" />
                {editingBank ? 'Actualizar' : 'Guardar'}
              </button>
              <button
                onClick={() => {
                  setShowBankForm(false);
                  setEditingBank(null);
                }}
                className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg shadow-md p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Bancos Registrados</h3>
          <div className="space-y-2 max-h-[600px] overflow-y-auto">
            {banks.map(bank => (
              <div
                key={bank.id}
                className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                  selectedBank?.id === bank.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-blue-300'
                }`}
                onClick={() => setSelectedBank(bank)}
              >
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1">
                    <h4 className="font-bold text-gray-900">{bank.name}</h4>
                    <p className="text-sm text-gray-600">{bank.account_type}</p>
                    {bank.account_number && (
                      <p className="text-xs text-gray-500">{bank.account_number}</p>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEditBank(bank);
                      }}
                      className="p-1 text-blue-600 hover:bg-blue-100 rounded"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteBank(bank.id);
                      }}
                      className="p-1 text-red-600 hover:bg-red-100 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-gray-200">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Balance:</span>
                    <span className={`font-bold ${bank.current_balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      ${bank.current_balance.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {banks.length === 0 && (
              <p className="text-center text-gray-500 py-8">No hay bancos registrados</p>
            )}
          </div>
        </div>

        {selectedBank && (
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900">
                  Transacciones - {selectedBank.name}
                </h3>
                <button
                  onClick={() => setShowTransactionForm(true)}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Nueva Transacción
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="bg-blue-50 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <DollarSign className="w-5 h-5 text-blue-600" />
                    <span className="text-sm text-gray-600">Balance Actual</span>
                  </div>
                  <p className={`text-2xl font-bold ${selectedBank.current_balance >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
                    ${selectedBank.current_balance.toFixed(2)}
                  </p>
                </div>

                <div className="bg-green-50 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <TrendingUp className="w-5 h-5 text-green-600" />
                    <span className="text-sm text-gray-600">Total Depósitos</span>
                  </div>
                  <p className="text-2xl font-bold text-green-600">
                    ${totalDeposits.toFixed(2)}
                  </p>
                </div>

                <div className="bg-red-50 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <TrendingDown className="w-5 h-5 text-red-600" />
                    <span className="text-sm text-gray-600">Total Retiros</span>
                  </div>
                  <p className="text-2xl font-bold text-red-600">
                    ${totalWithdrawals.toFixed(2)}
                  </p>
                </div>
              </div>

              <div className="space-y-3 max-h-[400px] overflow-y-auto">
                {transactions.map(transaction => (
                  <div
                    key={transaction.id}
                    className={`p-4 border rounded-lg ${
                      transaction.transaction_type === 'deposit'
                        ? 'bg-green-50 border-green-200'
                        : 'bg-red-50 border-red-200'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          {transaction.transaction_type === 'deposit' ? (
                            <TrendingUp className="w-5 h-5 text-green-600" />
                          ) : (
                            <TrendingDown className="w-5 h-5 text-red-600" />
                          )}
                          <span className="font-bold text-gray-900">
                            {transaction.transaction_type === 'deposit' ? 'Depósito' : 'Retiro'}
                          </span>
                        </div>
                        {transaction.description && (
                          <p className="text-sm text-gray-700 mb-1">{transaction.description}</p>
                        )}
                        <div className="flex items-center gap-4 text-xs text-gray-600">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(transaction.transaction_date).toLocaleDateString()}
                          </span>
                          {transaction.reference_number && (
                            <span className="flex items-center gap-1">
                              <FileText className="w-3 h-3" />
                              Ref: {transaction.reference_number}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className={`text-xl font-bold ${
                          transaction.transaction_type === 'deposit' ? 'text-green-600' : 'text-red-600'
                        }`}>
                          {transaction.transaction_type === 'deposit' ? '+' : '-'}${transaction.amount.toFixed(2)}
                        </p>
                        <p className="text-xs text-gray-600">
                          Balance: ${transaction.balance_after.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
                {transactions.length === 0 && (
                  <p className="text-center text-gray-500 py-8">No hay transacciones registradas</p>
                )}
              </div>
            </div>
          </div>
        )}

        {!selectedBank && (
          <div className="lg:col-span-2 bg-white rounded-lg shadow-md p-12">
            <div className="text-center text-gray-400">
              <CreditCard className="w-16 h-16 mx-auto mb-4" />
              <p className="text-lg">Seleccione un banco para ver sus transacciones</p>
            </div>
          </div>
        )}
      </div>

      {showTransactionForm && selectedBank && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h3 className="text-xl font-bold text-gray-900">Nueva Transacción</h3>
              <button
                onClick={() => setShowTransactionForm(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Tipo de Transacción *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setTransactionForm({ ...transactionForm, transaction_type: 'deposit' })}
                    className={`p-4 border-2 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                      transactionForm.transaction_type === 'deposit'
                        ? 'border-green-500 bg-green-50 text-green-700'
                        : 'border-gray-300 hover:border-green-300'
                    }`}
                  >
                    <TrendingUp className="w-5 h-5" />
                    Depósito
                  </button>
                  <button
                    onClick={() => setTransactionForm({ ...transactionForm, transaction_type: 'withdrawal' })}
                    className={`p-4 border-2 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                      transactionForm.transaction_type === 'withdrawal'
                        ? 'border-red-500 bg-red-50 text-red-700'
                        : 'border-gray-300 hover:border-red-300'
                    }`}
                  >
                    <TrendingDown className="w-5 h-5" />
                    Retiro
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Monto *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={transactionForm.amount}
                    onChange={(e) => setTransactionForm({ ...transactionForm, amount: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={transactionForm.transaction_date}
                    onChange={(e) => setTransactionForm({ ...transactionForm, transaction_date: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Número de Referencia
                </label>
                <input
                  type="text"
                  value={transactionForm.reference_number}
                  onChange={(e) => setTransactionForm({ ...transactionForm, reference_number: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="Ej: Comprobante, número de transferencia"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Descripción
                </label>
                <textarea
                  value={transactionForm.description}
                  onChange={(e) => setTransactionForm({ ...transactionForm, description: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  rows={3}
                  placeholder="Descripción de la transacción"
                />
              </div>

              <div className="bg-gray-50 rounded-lg p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Balance actual:</span>
                  <span className="font-bold text-gray-900">${selectedBank.current_balance.toFixed(2)}</span>
                </div>
                {transactionForm.amount && parseFloat(transactionForm.amount) > 0 && (
                  <div className="flex justify-between text-sm mt-2">
                    <span className="text-gray-600">Balance después:</span>
                    <span className={`font-bold ${
                      transactionForm.transaction_type === 'deposit'
                        ? 'text-green-600'
                        : selectedBank.current_balance - parseFloat(transactionForm.amount) >= 0
                        ? 'text-gray-900'
                        : 'text-red-600'
                    }`}>
                      ${(transactionForm.transaction_type === 'deposit'
                        ? selectedBank.current_balance + parseFloat(transactionForm.amount)
                        : selectedBank.current_balance - parseFloat(transactionForm.amount)
                      ).toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-3 p-6 border-t border-gray-200">
              <button
                onClick={handleSaveTransaction}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center justify-center gap-2"
              >
                <Save className="w-5 h-5" />
                Guardar Transacción
              </button>
              <button
                onClick={() => setShowTransactionForm(false)}
                className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
