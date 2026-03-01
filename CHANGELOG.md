# changes

## split frontend and backend
- to make this more dynamic and give the option to implement alternative frontends, I have split the app into two parts:
    1. the backend under [main.go](./cmd/expenseowl/main.go), which now serves only the API
    2. The frontend under [embed.go](./internal/web/embed.go) which now serves the frontend under port 5000
- this makes handling frontend changes a log easier, as we can see both parts as independent of each other

## implement API spec
- I have implemented an openapi spec, which we can use to serve a swaggerUI or, in my case add a bruno configuration to test the backend dynamically and play around with it
- this openapi spec also helps with adding frontends, as we can use it to generate objects and more

## implement first edition of a vite react app
- I have also implemented a starter for vite, which I will work on
- my plans for it
    - use your css classes as base to implement react components. This is probably the easiest way to use your design, which i am quite fond of
    - then implement the base pages new, basically the same structure youre using for your html pages


## how to run this now
- I dont know much about go, so youll know this better
    - run backend with `go run cmd/expenseowl/main.go`
    - run frontend with `go run internal/web/embed.go`
- dont have a build ready yet, I will need to write a compose file for it
