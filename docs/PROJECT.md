# Cavvie Challenge Website

## Purpose

The purpose of the Cavvie Challenge Website is to lose weight, excersise, and stretch, all while keeping everyone accountable.

## Website Flow Overview

The moment you click on the website, there should be an option to Log In (Log ins should be saved on the browser) and one to sign up. Signing up will require a code so nobody random can just sign up. Then, once you are in the website, the user needs to be able to log a workout, meal, calories for the day, weight, and stretching (maybe include that in the workout section). All of this should be public and visible to everyone, and being specific, you should be able to list what you ate under the meal/calories, and stretches done in the stretches section aswell as exercises done in the workout section. The next thing there should be is some kinda chat where people can just openly talk to each other, maybe add a way to mention a user or one of their workout/food posts. also for the meal posts allow images so a picture can be taken of the meal.

## Design Philosophy

This website should be mobile first and be optimized for mobile. It should have direct access to the phones camera for posts, bottom nav on mobile, large and easy buttons, aswell as default dark mode, and make it super easy to log activities.

## Specifics

### Login/Signup

To login, someone must enter their username and password and have it validated. For signing up, a person must enter a password twice to confirm, then enter a username, then a set code that I give out so that nobody random can sign up.

### Profiles

Allow for a customizable profile with picture, bio, recent activities, public goals, achievements visible, shared workout routines and meals, and public activity stats. Also show any stats the person wants to make public like weight and height.

### Community Feed

Kinda an instgram like feed with everyones activity in chronological order, also have emoji reactions to stuff, and being able to mention other people with it. There also needs to be filters and posts/announcements that celebrate goals for people.

### Posting Stuff

I want this to be as easy as possible. Allow people to choose either Fitness or Food, then choose the subgenre of Workout, Stretch, or Weight, then Meal, or Daily Calories, then have options for that. For example, workout should have different excersises you can choose and then the weight and reps and sets, and allow entering custom exercises. Then go ahead and add like little emojis representing what exercise works. Thats just an example of the kinda easy depth I want, but do that with each category. The user should also be able to upload a photo of the activity and a message with it if they want.

### Chat

This should be a fairly simple chat where anyone can just post a message to it, and you can mention other people and their posts in that chat.

### Personal Dashboard

Every person should have a dashboard showing their frequency of doing stuff, maybe like a graph or the squares that github does. Then there should be progress graphs for maybe weight in exercises or reps but definitely one for weight. I just kinda want it to be cool and rewarding to show up every day and see progress. Also have progress reports/summaries every week and month.

### Custom Goals

Allow users to create custom goals, and make those public so people can see progress in those areas, whether thats a very trackable thing like 8k steps or like curling 45s by December. They can also be things like consistency and less defined goals like maybe Improving Flexibility. I want goals to be customizable, recurring, and measurable.

### Achievements

I think there should be a simple achievement system, like you get an achievement for logging a workout, finishing 10 stretching sessions, or logging a calorie deficit or having x number of progress in a week. Probably lean toward giving more achievements for consistency and showing up.

### Calendar

Have a calendar where users can see their previous activities and when they did stuff, and maybe plan different fitness things like when they are going to the gym, maybe like recurring workouts or planned rest days or somethin like that.

### Workouts

Allow users to make workouts and save them using the exercises given by the app and any exercises that user enters on their own, also allow for naming them and sharing them easily. actually maybe let workouts be included in the chat or posts. Exercises should have a consistent few things to them, like Name, Primary/Secondary muscle groups, Equipment Neccesary, Category, and tracking metrics for it.

### Optional Metrics

We should add optional metrics for users that they can choose to have public or private like daily steps, rest days, and sleep duration. feel free to come up with more.

### Admin Panel

There needs to be a basic admin panel for me where I can generate/revoke invite codes, manage accounts, reset passwords, remove posts and messages, and manage certain things like the default exercise library.

### Notifications and Privacy

Allow users to choose what they will and wont show a little bit. posts should all be public, but things like calories eaten in a day and specifically weight should be able to be changed to be private information in some settings. We also need a notifications system with mentions, comment, and reactions, and reminders.

### Website References

I'm going for a website that kinda looks like a private version of Strava, Hevy, and Apple Fitness combined, and maybe the GitHub commit tracking thing. All references will be found at "C:\dev\cavvie-challenge\references"

### QOL

Allow users to edit and delete previous posts, log stuff retroactively, and search previous workouts, exercises, meals, and stretches. Also allow users to save frequently eaten meals to input like if I eat chicken, rice, and broccoli with honey mustard regularly, I can save that and just grab it from my food library to add, I should also be able to save the calories of that meal. Make sure activity posts are drafted so if someone closes the page, no progress is lost.

### Tech Stack

I want this app to be built on whatever frontend library you think is acceptable, I personally like basic HTML and CSS, but feel free to use like React, TS, and Vite aswell as Tailwind. For backend, go with flask, make sure to check all data going in to endpoints. Anyone who gets into the website is trusted, so you can be lax there, but really make sure the security to login/sign up is really good. For the DB, use a Postgres DB and SQLAlchemy 2.0 to interact with it, aswell as Alembic/Flask-Migrate for migrations, Flask-Login, Argon2id and secure session cookies for Auth. I also think you can use like Flask-SocketIO for live chat, and this will be hosted on Railway, so we can just use a Railway bucket for image storage. Use Recharts for graphs, and Pytest, Vitest, and Playwright for testing. We definitely need PWA support for this type of website, so do that however you can.

### Security

For this website, we need secure password hashing, rate limited login and signup endpoints, CSRF protection, persistent session cookies, server-side input validation, auth checks for any actions, image upload validation and size limiting, XSS protection, privacy enforcement at the API level, automated db backups, and removal of location metadata from photos.
