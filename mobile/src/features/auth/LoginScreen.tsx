import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getDisplayErrorMessage } from "@shared/errors";
import { env } from "@config/env";
import { buildWhatsAppUrl } from "@features/support/whatsapp";
import { authService } from "@services/auth/authService";
import { clientActivationContract } from "@features/admin/generated/clientActivation";
import { useAuth } from "./AuthProvider";

type AsyncState = {
  isLoading: boolean;
  message?: string;
  error?: string;
};

const initialAsyncState: AsyncState = {
  isLoading: false
};

const colors = {
  wine: "#351B1A",
  burgundy: "#5A1B1A",
  gold: "#8C6B36",
  beige: "#F5F1EA",
  white: "#FFFFFF"
};

const loginBackground = require("../../../assets/login-travel-photo.png");
const brandSymbol = require("../../../assets/casa-forte-symbol.png");
const activationPassword = clientActivationContract.FirstAccessInput.properties.password;
const passwordPolicy = new RegExp(activationPassword.pattern);

const AuthButton = ({
  label,
  onPress,
  disabled,
  variant = "primary"
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}) => (
  <Pressable
    accessibilityLabel={label}
    accessibilityRole="button"
    accessibilityState={{ disabled: Boolean(disabled) }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [
      styles.authButton,
      variant === "primary" ? styles.primaryButton : styles.secondaryButton,
      pressed && !disabled ? styles.pressedButton : undefined,
      disabled ? styles.disabledButton : undefined
    ]}
  >
    {label === "Validando..." ? (
      <View style={styles.loadingButtonContent}>
        <ActivityIndicator color={colors.white} size="small" />
        <Text style={styles.authButtonText}>{label}</Text>
      </View>
    ) : (
      <Text
        style={[
          styles.authButtonText,
          variant === "secondary" ? styles.secondaryButtonText : undefined
        ]}
      >
        {label}
      </Text>
    )}
  </Pressable>
);

export const LoginScreen = () => env.demoMode ? <DemoLoginScreen /> : <LiveLoginScreen />;

const DemoLoginScreen = () => {
  const auth = useAuth();
  return <ImageBackground source={loginBackground} resizeMode="cover" style={styles.background}>
    <StatusBar barStyle="dark-content" /><View style={styles.lightVeil} />
    <SafeAreaView style={styles.keyboardView}><ScrollView contentContainerStyle={[styles.scrollContent, { justifyContent: "center", gap: 24 }]}>
      <Image source={brandSymbol} resizeMode="contain" style={styles.brandSymbol} />
      <View style={styles.copyBlock}><Text style={styles.title}>Sua viagem começa aqui.</Text><Text style={styles.subtitle}>Conheça a experiência Casa Forte com viagens, reservas e documentos de demonstração.</Text></View>
      <View style={styles.bottomBlock}><AuthButton label="Entrar na demonstração" onPress={() => void auth.signIn("", "")} /><Text style={styles.feedbackText}>Dados fictícios para explorar o app.</Text></View>
    </ScrollView></SafeAreaView>
  </ImageBackground>;
};

const LiveLoginScreen = () => {
  const auth = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [firstAccess, setFirstAccess] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [state, setState] = useState<AsyncState>(initialAsyncState);
  const submitting = useRef(false);
  const passwordRef = useRef<TextInput>(null);
  const newPasswordRef = useRef<TextInput>(null);
  const confirmationRef = useRef<TextInput>(null);

  const canSubmit = auth.mfaChallenge
    ? /^\d{6}$/.test(mfaCode.replace(/\s/g, "")) && !state.isLoading
    : Boolean(username.trim() && password && (!firstAccess || (newPassword && confirmation))) && !state.isLoading;

  const handleSignIn = async () => {
    if (!canSubmit || submitting.current) {
      return;
    }

    if (firstAccess && !auth.mfaChallenge) {
      if (newPassword !== confirmation) {
        setState({ isLoading: false, error: "A confirmação precisa ser igual à nova senha." });
        return;
      }
      if (!passwordPolicy.test(newPassword) || newPassword.length > activationPassword.maxLength) {
        setState({ isLoading: false, error: "Use de 12 a 128 caracteres, com maiúscula, minúscula, número e símbolo, sem espaços." });
        return;
      }
    }

    submitting.current = true;
    setState({ isLoading: true });

    let activated = false;
    try {
      if (auth.mfaChallenge) {
        await auth.confirmMfaCode(mfaCode);
        setMfaCode("");
      } else if (firstAccess) {
        const email = username.trim();
        await authService.completeFirstAccess({ email, temporaryPassword: password.trim(), password: newPassword });
        activated = true;
        setFirstAccess(false);
        setPassword("");
        setNewPassword("");
        setConfirmation("");
        setIsPasswordVisible(false);
        await auth.signIn(email, newPassword);
      } else {
        await auth.signIn(username.trim(), password);
        setPassword("");
      }
      setState(initialAsyncState);
    } catch (caught) {
      setState({
        isLoading: false,
        error: getDisplayErrorMessage(caught, {
          fallback: firstAccess && !activated
            ? "Não foi possível concluir o primeiro acesso. Confira os dados do convite e tente novamente."
            : "Não foi possível entrar agora. Confira seu e-mail e senha e tente novamente."
        }),
        message: activated ? "Sua senha foi definida. Entre com a nova senha." : undefined
      });
    } finally { submitting.current = false; }
  };

  const handleAccessHelp = async () => {
    if (!env.supportWhatsAppPhone.replace(/\D/g, "")) {
      setState({ isLoading: false, message: "Entre em contato com a agência pelos canais do seu convite para solicitar acesso ou recuperar sua senha." });
      return;
    }
    const url = buildWhatsAppUrl({
      phoneNumber: env.supportWhatsAppPhone,
      message: "Olá, preciso de ajuda para acessar o app Casa Forte."
    });

    try {
      await Linking.openURL(url);
    } catch {
      setState({
        isLoading: false,
        message: "Não foi possível abrir o atendimento. Fale com a equipe Casa Forte pelos canais habituais."
      });
    }
  };

  return (
    <ImageBackground resizeMode="cover" source={loginBackground} style={styles.background}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.lightVeil} />
      <SafeAreaView style={styles.keyboardView}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
        style={styles.keyboardView}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          style={styles.scrollView}
        >
          <View style={styles.brandBlock}>
            <Image resizeMode="contain" source={brandSymbol} style={styles.brandSymbol} />
            <Text style={styles.brandKicker}>MINHA VIAGEM</Text>
            <Text style={styles.brandName}>CASA FORTE</Text>
            <Text style={styles.brandSuffix}>TURISMO</Text>
          </View>

          <View style={styles.copyBlock}>
            <Text style={styles.title}>{firstAccess ? "Vamos ativar sua conta" : "Sua viagem, sempre com você."}</Text>
            <Text style={styles.subtitle}>
              {firstAccess ? "Use a senha temporária recebida por e-mail para criar sua senha de acesso." : "Organização, segurança e tranquilidade em cada etapa da sua jornada."}
            </Text>
          </View>

          <View style={styles.bottomBlock}>
            {!auth.mfaChallenge ? (
              <View style={styles.credentialsBlock}>
                <Text style={styles.fieldLabel}>E-mail</Text>
                <TextInput
                  accessibilityLabel="E-mail"
                  editable={!state.isLoading}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onChangeText={(value) => {
                    setUsername(value);
                    setState(initialAsyncState);
                  }}
                  placeholder="voce@exemplo.com"
                  placeholderTextColor="rgba(51, 9, 8, 0.46)"
                  returnKeyType="next"
                  style={styles.input}
                  textContentType="emailAddress"
                  value={username}
                />
                <Text style={styles.fieldLabel}>{firstAccess ? "Senha temporária" : "Senha"}</Text>
                <View style={styles.passwordInputWrap}>
                  <TextInput
                    accessibilityLabel={firstAccess ? "Senha temporária" : "Senha"}
                    ref={passwordRef}
                    editable={!state.isLoading}
                    autoCapitalize="none"
                    autoComplete={firstAccess ? "off" : "current-password"}
                    autoCorrect={false}
                    onChangeText={(value) => {
                      setPassword(value);
                      setState(initialAsyncState);
                    }}
                    onSubmitEditing={firstAccess ? () => newPasswordRef.current?.focus() : handleSignIn}
                    placeholder={firstAccess ? "Senha do convite" : "Digite sua senha"}
                    placeholderTextColor="rgba(51, 9, 8, 0.46)"
                    returnKeyType={firstAccess ? "next" : "go"}
                    secureTextEntry={!isPasswordVisible}
                    style={[styles.input, styles.passwordInput]}
                    textContentType={firstAccess ? "none" : "password"}
                    value={password}
                  />
                  <Pressable
                    accessibilityLabel={isPasswordVisible ? "Ocultar senha" : "Mostrar senha"}
                    accessibilityRole="button"
                    disabled={state.isLoading}
                    accessibilityState={{ selected: isPasswordVisible }}
                    hitSlop={4}
                    onPress={() => setIsPasswordVisible((visible) => !visible)}
                    style={styles.passwordToggle}
                  >
                    <Text style={styles.passwordToggleText}>
                      {isPasswordVisible ? "Ocultar" : "Mostrar"}
                    </Text>
                  </Pressable>
                </View>
                {firstAccess ? (
                  <>
                    <Text style={styles.fieldLabel}>Nova senha</Text>
                    <TextInput
                      accessibilityLabel="Nova senha"
                      ref={newPasswordRef}
                      editable={!state.isLoading}
                      onSubmitEditing={() => confirmationRef.current?.focus()}
                      autoCapitalize="none"
                      autoComplete="new-password"
                      autoCorrect={false}
                      maxLength={activationPassword.maxLength}
                      onChangeText={(value) => { setNewPassword(value); setState(initialAsyncState); }}
                      returnKeyType="next"
                      secureTextEntry
                      style={styles.input}
                      textContentType="newPassword"
                      value={newPassword}
                    />
                    <Text style={styles.fieldLabel}>Confirmar nova senha</Text>
                    <TextInput
                      accessibilityLabel="Confirmar nova senha"
                      ref={confirmationRef}
                      editable={!state.isLoading}
                      autoCapitalize="none"
                      autoComplete="new-password"
                      autoCorrect={false}
                      maxLength={activationPassword.maxLength}
                      onChangeText={(value) => { setConfirmation(value); setState(initialAsyncState); }}
                      onSubmitEditing={handleSignIn}
                      returnKeyType="go"
                      secureTextEntry
                      style={styles.input}
                      textContentType="newPassword"
                      value={confirmation}
                    />
                    <Text style={styles.feedbackText}>Use de 12 a 128 caracteres, com maiúscula, minúscula, número e símbolo, sem espaços.</Text>
                  </>
                ) : null}
              </View>
            ) : null}

            {auth.mfaChallenge ? (
              <View style={styles.mfaBlock}>
                <Text style={styles.mfaInstructions}>
                  {auth.mfaChallenge.setupUri
                    ? "Adicione esta conta ao seu aplicativo autenticador usando o segredo abaixo. Depois informe o código de seis dígitos."
                    : "Informe o código de seis dígitos exibido no seu aplicativo autenticador."}
                </Text>
                {auth.mfaChallenge.sharedSecret ? (
                  <Text selectable style={styles.mfaSecret}>
                    Segredo de configuração: {auth.mfaChallenge.sharedSecret}
                  </Text>
                ) : null}
                <TextInput
                  accessibilityLabel="Código do aplicativo autenticador"
                  editable={!state.isLoading}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="number-pad"
                  maxLength={6}
                  onChangeText={(value) => {
                    setMfaCode(value.replace(/\D/g, "").slice(0, 6));
                    setState(initialAsyncState);
                  }}
                  onSubmitEditing={handleSignIn}
                  placeholder="Código de seis dígitos"
                  placeholderTextColor="rgba(51, 9, 8, 0.46)"
                  returnKeyType="go"
                  style={styles.input}
                  textContentType="oneTimeCode"
                  value={mfaCode}
                />
              </View>
            ) : null}

            {state.error ? (
              <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.feedbackError}>
                {state.error}
              </Text>
            ) : null}
            {state.message ? (
              <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>
                {state.message}
              </Text>
            ) : null}

            <AuthButton
              disabled={!canSubmit}
              label={
                state.isLoading
                  ? "Validando..."
                  : auth.mfaChallenge
                    ? "Confirmar código"
                    : firstAccess ? "Ativar e entrar" : "Entrar"
              }
              onPress={handleSignIn}
            />
            {!auth.mfaChallenge ? (
              <AuthButton
                disabled={state.isLoading}
                label={firstAccess ? "Voltar para entrar" : "Primeiro acesso"}
                variant="secondary"
                onPress={() => {
                  setFirstAccess((current) => !current);
                  setPassword("");
                  setNewPassword("");
                  setConfirmation("");
                  setIsPasswordVisible(false);
                  setState(initialAsyncState);
                }}
              />
            ) : null}
            <Pressable
              accessibilityLabel="Ajuda para solicitar acesso ou recuperar a senha"
              accessibilityRole="button"
              disabled={state.isLoading}
              hitSlop={4}
              onPress={() => {
                void handleAccessHelp();
              }}
              style={styles.accessHelpButton}
            >
              <Text style={styles.accessHelpText}>
                Precisa de acesso ou esqueceu a senha? Fale com a equipe
              </Text>
            </Pressable>
            {/^https:\/\//i.test(env.privacyPolicyUrl) ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  void Linking.openURL(env.privacyPolicyUrl).catch(() => {
                    setState((current) => ({ ...current, message: "Não foi possível abrir a política de privacidade. Tente novamente." }));
                  });
                }}
                style={styles.privacyLink}
              >
                <Text style={styles.accessHelpText}>Política de privacidade</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  privacyLink: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center"
  },
  background: {
    flex: 1
  },
  lightVeil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(255,248,239,0.82)" },
  keyboardView: {
    flex: 1
  },
  scrollView: {
    flex: 1
  },
  scrollContent: { alignItems: "center", flexGrow: 1, justifyContent: "center", gap: 20, paddingBottom: 24, paddingHorizontal: 20, paddingTop: 20, width: "100%", maxWidth: 500, alignSelf: "center" },
  brandBlock: { alignItems: "center", width: "100%", gap: 2 },
  brandSymbol: { height: 44, width: 62 },
  brandKicker: { color: colors.wine, fontSize: 10, fontWeight: "600", lineHeight: 15, marginTop: 4 },
  brandName: { color: colors.wine, fontSize: 22, fontWeight: "700", lineHeight: 28, textAlign: "center" },
  brandSuffix: { color: colors.wine, fontSize: 11, fontWeight: "500", letterSpacing: 2, lineHeight: 16, textAlign: "center" },
  copyBlock: { alignItems: "center", width: "100%", gap: 8 },
  title: { color: colors.wine, fontSize: 23, fontWeight: "700", lineHeight: 31, maxWidth: 350, textAlign: "center" },
  subtitle: { color: "#635750", fontSize: 13, lineHeight: 21, maxWidth: 350, textAlign: "center" },
  bottomBlock: { alignSelf: "center", backgroundColor: "#FFFFFF", borderColor: "#EAE4DD", borderRadius: 18, borderWidth: 1, gap: 12, padding: 18, width: "100%" },
  credentialsBlock: {
    gap: 8
  },
  fieldLabel: {
    color: colors.wine,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
    marginTop: 2
  },
  passwordInputWrap: {
    justifyContent: "center"
  },
  passwordInput: {
    paddingRight: 96
  },
  passwordToggle: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 8,
    position: "absolute",
    right: 10
  },
  passwordToggleText: {
    color: colors.burgundy,
    fontSize: 13,
    fontWeight: "700"
  },
  mfaBlock: {
    gap: 10
  },
  mfaInstructions: {
    color: colors.wine,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19
  },
  mfaSecret: {
    color: colors.burgundy,
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 19
  },
  input: { backgroundColor: "#FAF8F4", borderColor: "#E3DBD2", borderRadius: 12, borderWidth: 1, color: colors.wine, fontSize: 14, lineHeight: 21, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10 },
  feedbackText: { color: "#635750", fontSize: 12, lineHeight: 19, textAlign: "center" },
  feedbackError: {
    backgroundColor: "rgba(255, 255, 255, 0.84)",
    borderColor: "rgba(146, 59, 53, 0.38)",
    borderRadius: 14,
    borderWidth: 1,
    color: "#7B2D28",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19,
    padding: 12,
    textAlign: "center"
  },
  authButton: { alignItems: "center", borderRadius: 12, borderWidth: 1, justifyContent: "center", minHeight: 48, paddingHorizontal: 16, paddingVertical: 12, width: "100%" },
  primaryButton: {
    backgroundColor: colors.burgundy,
    borderColor: "rgba(187, 163, 116, 0.72)"
  },
  secondaryButton: { backgroundColor: "#FFFFFF", borderColor: "#E3DBD2" },
  pressedButton: {
    opacity: 0.84,
    transform: [{ scale: 0.99 }]
  },
  disabledButton: {
    opacity: 0.48
  },
  authButtonText: { color: colors.white, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  loadingButtonContent: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  },
  accessHelpButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  accessHelpText: { color: colors.burgundy, fontSize: 12, fontWeight: "500", lineHeight: 20, textAlign: "center" },
  secondaryButtonText: { color: colors.burgundy, fontWeight: "600" },
});
