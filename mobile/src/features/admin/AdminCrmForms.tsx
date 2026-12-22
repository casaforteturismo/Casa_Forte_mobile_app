import React, { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
  type TextInputProps
} from "react-native";
import type { Trip, TripStatus } from "@features/trips/types";
import { getDisplayErrorMessage } from "@shared/errors";
import { adminApi, tripStatusOptions, type AdminClient, type AdminSeller, type AdminTripInput } from "./adminApi";
import { formatDateInput, matchesSearch, parseTripDateInput } from "./adminCrm";
import { BackButton, Button, Chip, EmptyState, Feedback, SearchInput } from "./AdminCrmUi";
import { colors, styles } from "./adminCrmStyles";

type ClientInput = Parameters<typeof adminApi.createClient>[0];
type FormProps<T> = {
  busy: boolean;
  disabled: boolean;
  onCancel: () => void;
  onSave: (input: T) => Promise<void>;
};

const Field = ({ label, ...input }: TextInputProps & { label: string }) => (
  <View style={styles.field}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput
      autoCorrect={false}
      {...input}
      accessibilityLabel={label}
      placeholderTextColor={colors.muted}
      style={styles.input}
    />
  </View>
);

const FormActions = ({ children, onCancel, onSave, busy, disabled, label }: {
  children?: ReactNode;
  onCancel: () => void;
  onSave: () => void;
  busy: boolean;
  disabled: boolean;
  label: string;
}) => (
  <>
    {children}
    <View style={styles.formActions}>
      <Button label="Cancelar" variant="secondary" onPress={onCancel} disabled={busy} />
      <Button label={label} onPress={onSave} disabled={disabled} busy={busy} />
    </View>
  </>
);

export const ClientForm = ({ busy, disabled, onCancel, onSave }: FormProps<ClientInput>) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const submit = async () => {
    const address = email.trim().toLowerCase();
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("Informe o nome completo e um e-mail válido.");
      return;
    }
    setError("");
    try {
      await onSave({ name: name.trim(), email: address });
    } catch (caught) {
      const status = (caught as { response?: { status?: number } } | null)?.response?.status;
      setError(status === 409 ? "Já existe uma conta cadastrada com este e-mail." : getDisplayErrorMessage(caught, {
        fallback: "Não foi possível cadastrar o cliente."
      }));
    }
  };

  return (
    <View style={[styles.box, styles.form]}>
      <Field label="Nome completo" value={name} onChangeText={setName} autoCapitalize="words" maxLength={120} editable={!busy} />
      <Field label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" maxLength={180} editable={!busy} />
      <Text style={styles.caption}>O cliente receberá a senha temporária por e-mail e escolherá a senha definitiva no primeiro acesso.</Text>
      <FormActions onCancel={onCancel} onSave={() => void submit()} busy={busy} disabled={disabled} label="Cadastrar e enviar convite">
        {error ? <Feedback message={error} /> : null}
      </FormActions>
    </View>
  );
};

type Choice = { id: string; label: string; description?: string };

const Picker = ({ label, options, value, onChange, disabled }: {
  label: string;
  options: Choice[];
  value: Choice | undefined;
  onChange: (choice: Choice) => void;
  disabled: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value?.label ?? "Selecionar"}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => { setQuery(""); setOpen(true); }}
        style={[styles.pickerButton, disabled && styles.buttonDisabled]}
      >
        <Text style={styles.pickerValue}>{value?.label ?? "Selecionar"}</Text>
        <Text style={styles.chevron} importantForAccessibility="no">›</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.header}>
            <View style={[styles.headerRow, styles.frame]}>
              <BackButton onPress={() => setOpen(false)} />
              <Text accessibilityRole="header" style={styles.headerTitle}>{label}</Text>
            </View>
          </View>
          <FlatList
            data={options.filter((choice) => matchesSearch(query, choice.label, choice.description))}
            keyExtractor={(choice) => choice.id}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={[styles.frame, styles.content]}
            ListHeaderComponent={
              <SearchInput label="Buscar por nome ou e-mail" value={query} onChange={setQuery} />
            }
            ListEmptyComponent={<EmptyState label="Nenhum resultado para a busca." />}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: value?.id === item.id }}
                onPress={() => { onChange(item); setOpen(false); }}
                style={[styles.card, value?.id === item.id && styles.pickerOptionSelected]}
              >
                <Text style={styles.cardTitle}>{item.label}</Text>
                {item.description ? <Text style={styles.caption}>{item.description}</Text> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
};

export const TripForm = ({ clients, existing, presetClient, busy, disabled, onSave, onCancel, onAddClient }: FormProps<AdminTripInput> & {
  clients: AdminClient[];
  existing?: Trip;
  presetClient?: AdminClient;
  onAddClient: () => void;
}) => {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [destination, setDestination] = useState(existing?.destination ?? "");
  const [clientId, setClientId] = useState(existing?.clientId ?? presetClient?.clientId ?? "");
  const [sellerId, setSellerId] = useState(existing?.sellerId ?? "");
  const [start, setStart] = useState(formatDateInput(existing?.startDate ?? ""));
  const [end, setEnd] = useState(formatDateInput(existing?.endDate ?? ""));
  const [status, setStatus] = useState<TripStatus>(existing?.status ?? "DRAFT");
  const [error, setError] = useState("");
  const [sellerRequest, setSellerRequest] = useState(0);
  const [sellerError, setSellerError] = useState(false);
  const [sellers, setSellers] = useState<AdminSeller[]>();

  useEffect(() => {
    let active = true;
    setSellerError(false);
    adminApi.listSellers()
      .then((result) => { if (active) setSellers(result); })
      .catch(() => { if (active) setSellerError(true); });
    return () => { active = false; };
  }, [sellerRequest]);

  const clientOptions: Choice[] = clients
    .filter((client) => client.active || client.clientId === existing?.clientId)
    .map((client) => ({ id: client.clientId, label: client.username, description: client.email }));
  if (existing && !clientOptions.some(({ id }) => id === existing.clientId)) {
    clientOptions.unshift({ id: existing.clientId, label: existing.clientName || "Cliente vinculado" });
  }
  const selectedClient = clientOptions.find(({ id }) => id === clientId);

  const sellerOptions: Choice[] = (sellers ?? [])
    .filter((seller) => seller.active || seller.userId === existing?.sellerId)
    .map((seller) => ({ id: seller.userId, label: seller.username, description: seller.email }));
  if (!existing?.sellerId) {
    sellerOptions.unshift({ id: "", label: "Sem vendedor" });
  } else if (!sellerOptions.some(({ id }) => id === existing.sellerId)) {
    sellerOptions.unshift({ id: existing.sellerId, label: "Vendedor vinculado" });
  }

  const submit = async () => {
    const startDate = parseTripDateInput(start);
    const endDate = parseTripDateInput(end);
    if (!title.trim() || !destination.trim() || !selectedClient) {
      setError("Informe o título, o destino e o cliente da viagem.");
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError("Informe datas válidas no formato DD/MM/AAAA. O fim deve ser igual ou posterior ao início.");
      return;
    }

    const trimmedDestination = destination.trim();
    const clientName = clients.find((client) => client.clientId === clientId)?.username ?? existing?.clientName;
    setError("");
    try {
      await onSave({
        tripId: existing?.tripId,
        title: title.trim(),
        destination: trimmedDestination,
        clientId,
        clientName,
        sellerId: sellerId || undefined,
        startDate,
        endDate,
        status,
        ...(existing?.destination === trimmedDestination ? {
          destinationImageKey: existing.destinationImageKey ?? existing.imageKey,
          imageUrl: existing.imageUrl
        } : {})
      });
    } catch (caught) {
      setError(getDisplayErrorMessage(caught, { fallback: "Não foi possível salvar a viagem." }));
    }
  };

  return (
    <View style={[styles.box, styles.form]}>
      <Field label="Título" value={title} onChangeText={setTitle} maxLength={180} editable={!busy} />
      <Field label="Destino" value={destination} onChangeText={setDestination} maxLength={180} editable={!busy} />
      {presetClient && !existing ? (
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Cliente vinculado</Text>
          <Text style={styles.caption}>{presetClient.username}</Text>
        </View>
      ) : clientOptions.length ? (
        <Picker label="Cliente vinculado" options={clientOptions} value={selectedClient} onChange={({ id }) => setClientId(id)} disabled={busy} />
      ) : (
        <View style={styles.field}>
          <Text style={styles.caption}>Cadastre um cliente ativo para criar uma viagem.</Text>
          <Button label="Cadastrar cliente" variant="secondary" onPress={onAddClient} disabled={disabled} />
        </View>
      )}
      <View style={styles.dates}>
        <View style={styles.dateField}>
          <Field label="Data de início" placeholder="DD/MM/AAAA" value={start} onChangeText={(value) => setStart(formatDateInput(value))} keyboardType="number-pad" editable={!busy} />
        </View>
        <View style={styles.dateField}>
          <Field label="Data de fim" placeholder="DD/MM/AAAA" value={end} onChangeText={(value) => setEnd(formatDateInput(value))} keyboardType="number-pad" editable={!busy} />
        </View>
      </View>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Status da viagem</Text>
        <View style={styles.chips}>
          {tripStatusOptions.map((option) => (
            <Chip key={option.value} label={option.label} selected={status === option.value} disabled={busy} onPress={() => setStatus(option.value)} />
          ))}
        </View>
      </View>
      <View style={styles.field}>
        <Picker
          label="Vendedor responsável"
          options={sellerOptions}
          value={sellerOptions.find(({ id }) => id === sellerId)}
          onChange={({ id }) => setSellerId(id)}
          disabled={busy || !sellers}
        />
        {sellerError ? (
          <Feedback message="Não foi possível carregar os vendedores." onRetry={() => setSellerRequest((attempt) => attempt + 1)} />
        ) : !sellers ? <ActivityIndicator color={colors.brand} /> : null}
      </View>
      <FormActions onCancel={onCancel} onSave={() => void submit()} busy={busy} disabled={disabled || clientOptions.length === 0} label={existing ? "Salvar alterações" : "Cadastrar viagem"}>
        {error ? <Feedback message={error} /> : null}
      </FormActions>
    </View>
  );
};
