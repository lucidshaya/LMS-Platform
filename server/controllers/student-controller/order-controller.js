const paypal = require("../../helpers/paypal");
const Order = require("../../models/Order");
const Course = require("../../models/Course");
const StudentCourses = require("../../models/StudentCourses");

const createOrder = async (req, res) => {
  try {
    const {
      userId,
      userName,
      userEmail,
      orderStatus,
      paymentMethod,
      paymentStatus,
      orderDate,
      paymentId,
      payerId,
      instructorId,
      instructorName,
      courseImage,
      courseTitle,
      courseId,
      coursePricing,
    } = req.body;

    if (paymentMethod === "paypal") {
      // MOCK PAYPAL (Simulation)
      const newlyCreatedCourseOrder = new Order({
        userId,
        userName,
        userEmail,
        orderStatus: "pending",
        paymentMethod,
        paymentStatus: "initiated",
        orderDate,
        paymentId: "MOCK_PAY_ID",
        payerId: "MOCK_PAYER_ID",
        instructorId,
        instructorName,
        courseImage,
        courseTitle,
        courseId,
        coursePricing,
      });

      await newlyCreatedCourseOrder.save();

      res.status(201).json({
        success: true,
        data: {
          approveUrl: `${process.env.CLIENT_URL}/payment-return?paymentId=MOCK_PAY_ID&PayerID=MOCK_PAYER_ID`,
          orderId: newlyCreatedCourseOrder._id,
        },
      });
    } else if (paymentMethod === "paystack") {
      // Paystack initialization
      const params = JSON.stringify({
        email: userEmail,
        amount: coursePricing * 100, // Paystack amount is in kobo (or lowest currency unit)
        currency: "NGN", // Assuming NGN for Paystack, or USD if enabled. Let's default to USD if possible, but standard Paystack is NGN/GHS/ZAR. 
        // However, the course pricing is in USD. 
        // To simulate USD, we might need to convert or just assume 1 USD = 1 unit? 
        // USER didn't specify currency. Let's assume standard USD integration where applicable or just pass 'USD' if account supports it.
        // For safety in this test setup, I'll use USD but Paystack test keys often default to NGN.
        // Let's pass "USD" as currency.
        currency: "USD",
        callback_url: `${process.env.CLIENT_URL}/payment-return`,
        metadata: {
          userId,
          courseId,
          courseTitle
        }
      });

      try {
        const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
            "Content-Type": "application/json",
          },
          body: params,
        });

        const paystackData = await paystackResponse.json();

        if (paystackData.status) {
          const newlyCreatedCourseOrder = new Order({
            userId,
            userName,
            userEmail,
            orderStatus,
            paymentMethod,
            paymentStatus,
            orderDate,
            paymentId: paystackData.data.reference, // Paystack gives a reference. We can store it.
            payerId,
            instructorId,
            instructorName,
            courseImage,
            courseTitle,
            courseId,
            coursePricing,
          });

          await newlyCreatedCourseOrder.save();

          res.status(201).json({
            success: true,
            data: {
              approveUrl: paystackData.data.authorization_url,
              orderId: newlyCreatedCourseOrder._id,
            },
          });
        } else {
          res.status(500).json({
            success: false,
            message: paystackData.message || "Error creating Paystack payment",
          });
        }
      } catch (error) {
        console.log(error);
        res.status(500).json({
          success: false,
          message: "Error while creating paystack payment!",
        });
      }
    } else if (paymentMethod === "mock") {
      const newlyCreatedCourseOrder = new Order({
        userId,
        userName,
        userEmail,
        orderStatus: "pending",
        paymentMethod,
        paymentStatus: "initiated",
        orderDate,
        paymentId: "MOCK_PAY_ID",
        payerId: "MOCK_PAYER_ID",
        instructorId,
        instructorName,
        courseImage,
        courseTitle,
        courseId,
        coursePricing,
      });

      await newlyCreatedCourseOrder.save();

      res.status(201).json({
        success: true,
        data: {
          approveUrl: `${process.env.CLIENT_URL}/payment-return?paymentId=MOCK_PAY_ID&PayerID=MOCK_PAYER_ID`,
          orderId: newlyCreatedCourseOrder._id,
        },
      });
    }
  } catch (err) {
    console.log(err);
    res.status(500).json({
      success: false,
      message: "Some error occured!",
    });
  }
};

const capturePaymentAndFinalizeOrder = async (req, res) => {
  try {
    const { paymentId, payerId, orderId } = req.body;

    let order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order can not be found",
      });
    }

    if (order.paymentMethod === "paypal") {
      // MOCK LOGIC for Capture
      order.paymentStatus = "paid";
      order.orderStatus = "confirmed";
      order.paymentId = paymentId;
      order.payerId = payerId;
    } else if (order.paymentMethod === "paystack") {
      // Verify Paystack transaction
      // paymentId here should be the reference passed from frontend
      const reference = paymentId;

      const verificationResponse = await fetch(`https://api.paystack.co/transaction/verify/${reference}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        },
      });

      const verificationData = await verificationResponse.json();

      if (verificationData.status && verificationData.data.status === "success") {
        order.paymentStatus = "paid";
        order.orderStatus = "confirmed";
        order.paymentId = reference;
        // payerId is not really used for Paystack, maybe customer code?
        order.payerId = verificationData.data.customer.customer_code || payerId;
      } else {
        return res.status(400).json({
          success: false,
          message: "Payment verification failed",
        });
      }
    }

    await order.save();

    //update out student course model
    const studentCourses = await StudentCourses.findOne({
      userId: order.userId,
    });

    if (studentCourses) {
      studentCourses.courses.push({
        courseId: order.courseId,
        title: order.courseTitle,
        instructorId: order.instructorId,
        instructorName: order.instructorName,
        dateOfPurchase: order.orderDate,
        courseImage: order.courseImage,
      });

      await studentCourses.save();
    } else {
      const newStudentCourses = new StudentCourses({
        userId: order.userId,
        courses: [
          {
            courseId: order.courseId,
            title: order.courseTitle,
            instructorId: order.instructorId,
            instructorName: order.instructorName,
            dateOfPurchase: order.orderDate,
            courseImage: order.courseImage,
          },
        ],
      });

      await newStudentCourses.save();
    }

    //update the course schema students
    await Course.findByIdAndUpdate(order.courseId, {
      $addToSet: {
        students: {
          studentId: order.userId,
          studentName: order.userName,
          studentEmail: order.userEmail,
          paidAmount: order.coursePricing,
        },
      },
    });

    res.status(200).json({
      success: true,
      message: "Order confirmed",
      data: order,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      success: false,
      message: "Some error occured!",
    });
  }
};

module.exports = { createOrder, capturePaymentAndFinalizeOrder };
