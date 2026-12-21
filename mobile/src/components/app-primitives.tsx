import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AlertButton,
  type PressableProps,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import {
  forwardRef,
  isValidElement,
  type ComponentRef,
  type ReactNode,
  useMemo,
  useSyncExternalStore,
} from "react";
import { useColorScheme } from "react-native";
import {
  SafeAreaView,
  type SafeAreaViewProps,
} from "react-native-safe-area-context";
import {
  getActiveLanguage,
  subscribeToActiveLanguage,
  translateText,
} from "@/constants/translations";

const darkColorMap: Record<string, string> = {
  "#FFFFFF": "#1C1D22",
  "#FFF": "#1C1D22",
  "#F7F8FA": "#111216",
  "#F7F8F5": "#111216",
  "#F8F9FC": "#111216",
  "#F8FAFC": "#111216",
  "#F8F8F8": "#202127",
  "#F2F3F5": "#2C2D34",
  "#F1F2F4": "#2C2D34",
  "#F4F5F8": "#2C2D34",
  "#F6F4FC": "#292632",
  "#F0EDFA": "#302B3D",
  "#D1D5DB": "#43454D",
  "#FFECEC": "#3A2226",
  "#FFF4E5": "#3B3020",
  "#FFF4E0": "#3B3020",
  "#EAF7EE": "#20352A",
  "#E8F7EF": "#20352A",
  "#EEEEEE": "#36373E",
  "#E9E9E9": "#36373E",
  "#E8EAF0": "#36373E",
  "#E4E4E4": "#36373E",
  "#E2E5E9": "#36373E",
  "#111111": "#F5F5F6",
  "#111": "#F5F5F6",
  "#171717": "#F5F5F6",
  "#19172A": "#F5F5F6",
  "#172033": "#F5F5F6",
  "#222222": "#E7E7EA",
  "#222": "#E7E7EA",
  "#333333": "#D2D3D7",
  "#333": "#D2D3D7",
  "#555555": "#B9BBC2",
  "#555": "#B9BBC2",
  "#626675": "#B9BBC2",
  "#7A7E8C": "#B9BBC2",
  "#AAA": "#9B9DA5",
  "#AAAAAA": "#9B9DA5",
  "#666666": "#B9BBC2",
  "#64748B": "#B9BBC2",
  "#707482": "#B9BBC2",
  "#777777": "#A7A9B0",
  "#777": "#A7A9B0",
  "#888888": "#9B9DA5",
  "#888": "#9B9DA5",
  "#999999": "#898B94",
  "#999": "#898B94",
  "#B42318": "#FF8A80",
  "#5F2120": "#F5B7B1",
  "#D32F2F": "#FF7B72",
  "#DC2626": "#FF7777",
  "#D97706": "#FFB454",
  "#D88900": "#FFBE55",
  "#15803D": "#4ADE80",
  "#16834A": "#4ADE80",
  "#D33A3A": "#FF7777",
  "#D35400": "#FF9B54",
  "#208AEF": "#1565C0",
  "#372A79": "#B7A7FF",
  "#5B47C2": "#A99BFF",
};
const darkTextColorMap: Record<string, string> = {
  "#208AEF": "#73B5FF",
};

function mapStyle<T extends ViewStyle | TextStyle>(
  style: StyleProp<T>,
  isDark: boolean
): StyleProp<T> {
  if (!isDark) return style;

  const flattened = StyleSheet.flatten(style);
  if (!flattened) return style;
  const flattenedValues = flattened as Record<string, unknown>;
  let mapped: Record<string, unknown> | undefined;

  for (const key of [
    "backgroundColor",
    "borderColor",
    "borderBottomColor",
    "tintColor",
    "color",
  ] as const) {
    const color = flattenedValues[key];

    if (typeof color === "string") {
      const normalizedColor = color.toUpperCase();
      const darkColor =
        key === "backgroundColor"
          ? darkColorMap[normalizedColor]
          : darkTextColorMap[normalizedColor] ?? darkColorMap[normalizedColor];
      if (darkColor && darkColor !== color) {
        mapped ??= { ...flattened };
        mapped[key] = darkColor;
      }
    }
  }

  return (mapped ?? style) as StyleProp<T>;
}

function useMappedStyle<T extends ViewStyle | TextStyle>(
  style: StyleProp<T>,
  isDark: boolean
): StyleProp<T> {
  return useMemo(() => mapStyle(style, isDark), [style, isDark]);
}

function useAppLanguage() {
  return useSyncExternalStore(
    subscribeToActiveLanguage,
    getActiveLanguage,
    getActiveLanguage
  );
}

function translateChildren(
  children: ReactNode,
  language: "en" | "hi"
): ReactNode {
  if (typeof children === "string") {
    return translateText(children, language);
  }

  if (Array.isArray(children)) {
    return children.map((child) => translateChildren(child, language));
  }

  return children;
}

function getAccessibleText(
  children: ReactNode,
  language: "en" | "hi"
): string {
  if (typeof children === "string") {
    return translateText(children, language);
  }

  if (typeof children === "number") {
    return String(children);
  }

  if (Array.isArray(children)) {
    return children
      .map((child) => getAccessibleText(child, language))
      .filter(Boolean)
      .join(" ");
  }

  if (
    isValidElement<{ accessible?: boolean; children?: ReactNode }>(children)
  ) {
    if (children.props.accessible === false) return "";
    return getAccessibleText(children.props.children, language);
  }

  return "";
}

export function AppView({ style, ...props }: ViewProps) {
  const colorScheme = useColorScheme();
  const mappedStyle = useMappedStyle(style, colorScheme === "dark");

  return (
    <View
      {...props}
      style={mappedStyle}
    />
  );
}

type AppTextProps = TextProps & {
  translate?: boolean;
};

export function AppText({
  children,
  style,
  translate = true,
  ...props
}: AppTextProps) {
  const colorScheme = useColorScheme();
  const language = useAppLanguage();
  const mappedStyle = useMappedStyle(style, colorScheme === "dark");
  const translatedChildren = useMemo(
    () => (translate ? translateChildren(children, language) : children),
    [children, language, translate]
  );

  return (
    <Text
      {...props}
      style={mappedStyle}
    >
      {translatedChildren}
    </Text>
  );
}

export function AppLoadingText(props: AppTextProps) {
  return (
    <AppText
      {...props}
      accessibilityRole="progressbar"
      accessibilityLiveRegion="polite"
      accessibilityState={{ busy: true }}
    />
  );
}

export const AppPressable = forwardRef<
  ComponentRef<typeof Pressable>,
  PressableProps
>(
  function AppPressable(
    {
      children,
      style,
      accessibilityLabel,
      accessibilityHint,
      accessibilityRole,
      accessibilityState,
      disabled,
      hitSlop,
      ...props
    },
    ref
  ) {
    const colorScheme = useColorScheme();
    const language = useAppLanguage();
    const resolvedAccessibilityState = useMemo(() => {
      if (!accessibilityState && disabled === undefined) return undefined;
      return {
        ...accessibilityState,
        ...(disabled === undefined ? {} : { disabled }),
      };
    }, [accessibilityState, disabled]);
    const resolvedAccessibilityLabel = useMemo(
      () =>
        accessibilityLabel
          ? translateText(accessibilityLabel, language)
          : typeof children === "function"
            ? undefined
            : getAccessibleText(children, language) || undefined,
      [accessibilityLabel, children, language]
    );
    const isDark = colorScheme === "dark";
    const mappedStyle = useMemo<PressableProps["style"]>(
      () => {
        if (typeof style !== "function") {
          return mapStyle(style, isDark);
        }

        return (state) => mapStyle(style(state), isDark);
      },
      [isDark, style]
    );

    return (
      <Pressable
        {...props}
        ref={ref}
        accessibilityRole={accessibilityRole ?? "button"}
        accessibilityLabel={resolvedAccessibilityLabel}
        accessibilityState={resolvedAccessibilityState}
        accessibilityHint={
          accessibilityHint
            ? translateText(accessibilityHint, language)
            : accessibilityHint
        }
        disabled={disabled}
        hitSlop={hitSlop ?? 6}
        style={mappedStyle}
      >
        {children}
      </Pressable>
    );
  }
);

export function AppScreenHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
}) {
  return (
    <View style={styles.screenHeader}>
      <AppPressable
        style={styles.screenHeaderBackButton}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <AppText style={styles.screenHeaderBackText}>‹</AppText>
      </AppPressable>

      <View style={styles.screenHeaderTitleContainer}>
        <AppText style={styles.screenHeaderTitle} numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText style={styles.screenHeaderSubtitle} numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      <View style={styles.screenHeaderTrailingSpace} />
    </View>
  );
}

export function AppScrollView({ style, contentContainerStyle, ...props }: ScrollViewProps) {
  const colorScheme = useColorScheme();
  const mappedStyle = useMappedStyle(style, colorScheme === "dark");
  const mappedContentContainerStyle = useMappedStyle(
    contentContainerStyle,
    colorScheme === "dark"
  );

  return (
    <ScrollView
      {...props}
      style={mappedStyle}
      contentContainerStyle={mappedContentContainerStyle}
    />
  );
}

const styles = StyleSheet.create({
  screenHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    marginBottom: 12,
    gap: 8,
  },
  screenHeaderBackButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  screenHeaderBackText: {
    color: "#111111",
    fontSize: 30,
    lineHeight: 34,
    textAlign: "center",
    includeFontPadding: false,
  },
  screenHeaderTitleContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 0,
  },
  screenHeaderTitle: {
    color: "#111111",
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  screenHeaderSubtitle: {
    color: "#777777",
    fontSize: 13,
    marginTop: 2,
    textAlign: "center",
  },
  screenHeaderTrailingSpace: {
    width: 44,
  },
});

export function AppTextInput({
  style,
  placeholder,
  placeholderTextColor,
  accessibilityLabel,
  ...props
}: TextInputProps) {
  const colorScheme = useColorScheme();
  const language = useAppLanguage();
  const isDark = colorScheme === "dark";
  const mappedStyle = useMemo(
    () =>
      mapStyle(
        isDark ? [{ color: "#F5F5F6" }, style] : style,
        isDark
      ),
    [isDark, style]
  );

  return (
    <TextInput
      {...props}
      placeholder={
        placeholder
          ? translateText(placeholder, language)
          : placeholder
      }
      accessibilityLabel={
        accessibilityLabel
          ? translateText(accessibilityLabel, language)
          : accessibilityLabel
      }
      style={mappedStyle}
      placeholderTextColor={
        isDark
          ? typeof placeholderTextColor === "string"
            ? darkColorMap[placeholderTextColor.toUpperCase()] ??
              placeholderTextColor
            : placeholderTextColor ?? "#898B94"
          : placeholderTextColor
      }
    />
  );
}

export function AppSafeAreaView({ style, ...props }: SafeAreaViewProps) {
  const colorScheme = useColorScheme();
  const mappedStyle = useMappedStyle(style, colorScheme === "dark");

  return (
    <SafeAreaView
      {...props}
      style={mappedStyle}
    />
  );
}

export const AppAlert = {
  alert(
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: Parameters<typeof Alert.alert>[3]
  ) {
    const language = getActiveLanguage();

    Alert.alert(
      translateText(title, language),
      message ? translateText(message, language) : undefined,
      buttons?.map((button) => ({
        ...button,
        text: button.text
          ? translateText(button.text, language)
          : undefined,
      })),
      options
    );
  },
};



