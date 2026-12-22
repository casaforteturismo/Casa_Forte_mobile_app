import React from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  TextInput,
  View
} from "react-native";
import type { Trip } from "@features/trips/types";
import { tripStatusOptions, type AdminClient } from "./adminApi";
import { clientAccessLabel, formatTripPeriod } from "./adminCrm";
import { colors, styles } from "./adminCrmStyles";

export const icons = {
  home: require("../../../assets/icons/home.png"),
  clients: require("../../../assets/icons/profile.png"),
  trips: require("../../../assets/icons/plane.png")
};

export const Button = ({ label, onPress, variant = "primary", disabled = false, busy = false }: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "gold";
  disabled?: boolean;
  busy?: boolean;
}) => (
  <Pressable
    accessibilityLabel={label}
    accessibilityRole="button"
    accessibilityState={{ disabled: disabled || busy, busy }}
    disabled={disabled || busy}
    onPress={onPress}
    style={({ pressed }) => [
      styles.button,
      variant === "secondary" && styles.buttonSecondary,
      variant === "gold" && styles.heroButton,
      disabled && styles.buttonDisabled,
      pressed && styles.pressed
    ]}
  >
    {busy ? <ActivityIndicator color={variant === "primary" ? colors.white : colors.brand} /> : (
      <Text style={[
        styles.buttonLabel,
        variant === "secondary" && styles.buttonSecondaryLabel,
        variant === "gold" && styles.heroButtonText
      ]}>{label}</Text>
    )}
  </Pressable>
);

export const BackButton = ({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) => (
  <Pressable
    accessibilityLabel="Voltar"
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={[styles.iconTile, styles.backButton, disabled && styles.buttonDisabled]}
  >
    <Text style={[styles.buttonSecondaryLabel, styles.backArrow]}>‹</Text>
  </Pressable>
);

export const SearchInput = ({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <TextInput
    accessibilityLabel={label}
    autoCapitalize="none"
    autoCorrect={false}
    clearButtonMode="while-editing"
    onChangeText={onChange}
    placeholder={label}
    placeholderTextColor={colors.muted}
    returnKeyType="search"
    style={[styles.input, styles.search]}
    value={value}
  />
);

export const Chip = ({ label, selected, onPress, disabled = false }: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected, disabled }}
    disabled={disabled}
    onPress={onPress}
    style={[styles.chip, selected && styles.chipActive, disabled && styles.buttonDisabled]}
  >
    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{label}</Text>
  </Pressable>
);

export const EmptyState = ({ label }: { label: string }) => (
  <View style={styles.empty}><Text style={styles.caption}>{label}</Text></View>
);

export const Feedback = ({ message, success = false, onRetry }: {
  message: string;
  success?: boolean;
  onRetry?: () => void;
}) => (
  <View accessibilityLiveRegion="polite" style={[styles.feedback, success ? styles.success : styles.error]}>
    <Text accessibilityRole="alert" style={success ? styles.successText : styles.errorText}>{message}</Text>
    {onRetry ? <Button label="Tentar novamente" variant="secondary" onPress={onRetry} /> : null}
  </View>
);

export const Avatar = ({ name }: { name: string }) => {
  const words = name.trim().split(/\s+/);
  const initials = (words.length > 1 ? words[0][0] + words[words.length - 1][0] : name.slice(0, 2)).toUpperCase();
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{initials}</Text>
    </View>
  );
};

type Tone = "neutral" | "green" | "amber" | "red";

const badgeStyles = {
  neutral: { box: styles.badgeNeutral, text: styles.badgeNeutralText },
  green: { box: styles.badgeGreen, text: styles.badgeGreenText },
  amber: { box: styles.badgeAmber, text: styles.badgeAmberText },
  red: { box: styles.badgeRed, text: styles.badgeRedText }
};

const Badge = ({ label, tone }: { label: string; tone: Tone }) => (
  <View style={[styles.badge, badgeStyles[tone].box]}>
    <Text style={[styles.badgeText, badgeStyles[tone].text]}>{label}</Text>
  </View>
);

export const ClientBadge = ({ client }: { client: AdminClient }) => (
  <Badge label={clientAccessLabel(client)} tone={!client.active ? "neutral" : client.passwordSetupRequired ? "amber" : "green"} />
);

export const ClientCard = ({ client, tripCount, onPress }: {
  client: AdminClient;
  tripCount: number;
  onPress: () => void;
}) => (
  <Pressable
    accessibilityRole="button"
    onPress={onPress}
    style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}
  >
    <Avatar name={client.username} />
    <View style={styles.grow}>
      <Text style={styles.cardTitle}>{client.username}</Text>
      {client.email ? <Text style={styles.caption}>{client.email}</Text> : null}
      <View style={styles.cardMeta}>
        <ClientBadge client={client} />
        <Text style={styles.caption}>{tripCount} {tripCount === 1 ? "viagem" : "viagens"}</Text>
      </View>
    </View>
    <Text style={styles.chevron} importantForAccessibility="no">›</Text>
  </Pressable>
);

const tripTones: Record<Trip["status"], Tone> = {
  DRAFT: "neutral",
  CONFIRMED: "green",
  IN_PROGRESS: "green",
  COMPLETED: "neutral",
  CANCELLED: "red",
  BLOCKED: "amber"
};

export const TripCard = ({ trip, clientName, onPress }: {
  trip: Trip;
  clientName?: string;
  onPress: () => void;
}) => {
  const label = tripStatusOptions.find(({ value }) => value === trip.status)?.label ?? trip.status;
  const title = trip.title || trip.destination || "Viagem";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Abre o formulário de edição da viagem"
      onPress={onPress}
      style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}
    >
      <View style={styles.iconTile}><Image source={icons.trips} style={styles.icon} /></View>
      <View style={styles.grow}>
        <Text style={styles.cardTitle}>{title}</Text>
        {trip.destination && trip.destination !== title ? <Text style={styles.caption}>{trip.destination}</Text> : null}
        {clientName ? <Text style={styles.caption}>{clientName}</Text> : null}
        <Text style={styles.caption}>{formatTripPeriod(trip)}</Text>
        <View style={styles.cardMeta}><Badge label={label} tone={tripTones[trip.status] ?? "neutral"} /></View>
      </View>
      <Text style={styles.chevron} importantForAccessibility="no">›</Text>
    </Pressable>
  );
};
