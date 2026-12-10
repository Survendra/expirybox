import { type ComponentProps } from "react";
import {
  TabList,
  TabSlot,
  Tabs,
  TabTrigger,
  type TabTriggerSlotProps,
} from "expo-router/ui";
import { router, usePathname, type Href } from "expo-router";
import {
  Image,
  StyleSheet,
  type ImageSourcePropType,
} from "react-native";
import {
  AppPressable as Pressable,
  AppSafeAreaView as SafeAreaView,
  AppText as Text,
  AppView as View,
} from "@/components/app-primitives";

export default function AppTabs() {
  const pathname = usePathname();
  const isSettingsRoute = pathname === "/explore";

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <Tabs>
        <TabList style={styles.hiddenTabList}>
          <TabTrigger name="home" href={"/" as Href} />
          <TabTrigger name="calendar" href={"/calendar" as Href} />
          <TabTrigger name="explore" href={"/explore" as Href} />
        </TabList>

        <View style={styles.appBar}>
          <Pressable
            style={styles.brand}
            onPress={() => router.replace("/")}
            accessibilityRole="button"
            accessibilityLabel="Go to ExpiryBox home"
          >
            <Image
              source={require("@/assets/images/favicon.png")}
              style={styles.brandLogo}
              accessibilityLabel="ExpiryBox logo"
            />
            <Text style={styles.brandName}>ExpiryBox</Text>
          </Pressable>

          <View style={styles.navigation}>
            <TabTrigger name="home" asChild>
              <TabButton
                label="Home"
                icon={require("@/assets/images/tabIcons/home.png")}
              />
            </TabTrigger>
            <TabTrigger name="calendar" asChild>
              <TabButton
                label="Calendar"
                icon={require("@/assets/images/tabIcons/calendar.png")}
              />
            </TabTrigger>
          </View>

          <Pressable
            style={[
              styles.settingsButton,
              isSettingsRoute && styles.settingsButtonActive,
            ]}
            onPress={() => {
              if (!isSettingsRoute) {
                router.push("/explore");
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            accessibilityState={{ selected: isSettingsRoute }}
          >
            <Text
              style={[
                styles.settingsIcon,
                isSettingsRoute && styles.settingsIconActive,
              ]}
            >
              ⚙
            </Text>
          </Pressable>
        </View>

        <TabSlot style={styles.slot} />
      </Tabs>
    </SafeAreaView>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, "ref"> & {
  ref?: ComponentProps<typeof Pressable>["ref"];
  label: string;
  icon: ImageSourcePropType;
};

function TabButton({
  isFocused,
  label,
  icon,
  ref,
  ...props
}: TabButtonProps) {
  return (
    <Pressable
      {...props}
      ref={ref}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [
        styles.tabButton,
        isFocused && styles.tabButtonSelected,
        pressed && styles.tabButtonPressed,
      ]}
    >
      <Image
        source={icon}
        style={[
          styles.tabIcon,
          isFocused && styles.tabIconSelected,
        ]}
      />
      <Text
        style={[
          styles.tabLabel,
          isFocused && styles.tabLabelSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8F9FC",
  },
  hiddenTabList: {
    display: "none",
  },
  appBar: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E8EAF0",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 5,
    gap: 6,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  brandLogo: {
    width: 30,
    height: 30,
    borderRadius: 9,
    resizeMode: "contain",
  },
  brandName: {
    color: "#19172A",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  navigation: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: 2,
  },
  tabButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabButtonSelected: {
    borderBottomColor: "#5B47C2",
  },
  tabButtonPressed: {
    backgroundColor: "#F6F4FC",
  },
  tabIcon: {
    width: 16,
    height: 16,
    resizeMode: "contain",
    tintColor: "#7A7E8C",
  },
  tabIconSelected: {
    tintColor: "#5B47C2",
  },
  tabLabel: {
    color: "#707482",
    fontSize: 12,
    fontWeight: "600",
  },
  tabLabelSelected: {
    color: "#372A79",
  },
  settingsButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F4F5F8",
  },
  settingsButtonActive: {
    backgroundColor: "#F0EDFA",
  },
  settingsIcon: {
    color: "#626675",
    fontSize: 18,
  },
  settingsIconActive: {
    color: "#5B47C2",
  },
  slot: {
    flex: 1,
  },
});
