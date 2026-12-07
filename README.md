# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Preview the sign-in screen

Open the app in the iOS simulator from the Expo CLI. The visual preview and **Continue as guest** work in Expo Go.

## Test Clerk sign-in

1. Set `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` in `.env` or `.env.local` using the existing Clerk application's development publishable key.
2. In that Clerk development instance, enable Apple and Google for sign-up and sign-in. Under **Native applications**, allowlist `codexgram://sso-callback` for mobile SSO.
3. Open an iOS development build so it can receive the OAuth callback. Sign in, reopen the app to check that the session persists, then select **Sign out** under **Profile → Settings**.

[Clerk OAuth setup](https://clerk.com/docs/guides/development/custom-flows/authentication/oauth-connections)

## Test the social features

1. In the Clerk development dashboard, activate the [Convex integration](https://dashboard.clerk.com/apps/setup/convex) using the same Clerk instance as your Expo publishable key.
2. In your Convex development deployment, set `CLERK_JWT_ISSUER_DOMAIN` to the Clerk Frontend API URL and run `npx convex dev`. Expo reads `EXPO_PUBLIC_CONVEX_URL` for data and `EXPO_PUBLIC_CONVEX_SITE_URL` for uploads.
3. Rebuild the iOS development app after installing the media modules. Sign in, choose a username, create a post, and look for it under **Profile → Submissions**.
4. Use the Convex dashboard's **Functions** view to run `posts:reviewQueue` with `{"paginationOpts":{"numItems":20,"cursor":null}}`. The result contains the post ID and media storage ID. Review the file in the dashboard and run `posts:review` with `{"id":"<post-id>","decision":"approved"}` or the decision `"rejected"`.
5. On a second account, follow the author and verify the post appears on Home. Try liking and commenting from either Home or the post detail.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
